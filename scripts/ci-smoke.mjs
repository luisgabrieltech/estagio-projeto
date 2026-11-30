import assert from 'node:assert/strict'
const url = process.env.NEXTAUTH_URL
assert.ok(url, 'Defina NEXTAUTH_URL para o teste de integração')
function client() {
  const jar = new Map()
  return async (path, {method='GET', json, body, status=200}={}) => {
    const response = await fetch(url+path, {
      method, redirect:'manual',
      headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; '), ...(json ? {'content-type':'application/json'} : {})},
      body:json ? JSON.stringify(json) : body,
    })
    for(const cookie of response.headers.getSetCookie()) {
      const pair=cookie.split(';')[0], i=pair.indexOf('=')
      jar.set(pair.slice(0,i),pair.slice(i+1))
    }
    if (status !== null) assert.equal(response.status,status,method+' '+path)
    return response
  }
}
const data=async response=>(await response.json()).data
async function login(request,email,role) {
  const {csrfToken}=await (await request('/api/auth/csrf')).json()
  await request('/api/auth/callback/credentials',{method:'POST',status:null,body:new URLSearchParams({
    csrfToken,email,password:process.env.DEMO_SEED_PASSWORD,callbackUrl:url,json:'true',
  })})
  const session=await (await request('/api/auth/session')).json()
  assert.equal(session.user?.role,role)
}
const admin=client(), docente=client(), visitor=client()
await login(admin,'admin@example.test','ADMIN')
await login(docente,'docente@example.test','USER')
console.log('OK login administrativo e docente')
const form=await data(await admin('/api/forms',{method:'POST',status:201,json:{
  title:'Avaliação de teste de portfólio',description:'Dados fictícios para validar a instalação limpa.',
  category:'DOCENTES',generatesCertificate:true,certificateHours:'2',
  questions:[{text:'Como participou?',type:'MULTIPLE_CHOICE',required:true,customId:'participation',options:['Presencial','Remoto']},
    {text:'Em qual sala?',type:'TEXT',required:true,conditional:{dependsOn:'participation',operator:'AND',conditions:[{type:'equals',value:'Presencial'}]}}]
}}))
await admin('/api/forms',{method:'PATCH',json:{id:form.id,status:'ACTIVE'}})
await admin('/api/forms?action=visibility',{method:'PATCH',json:{id:form.id,status:'AVAILABLE',visibleToRoles:['DOCENTE']}})
const visible=await data(await docente('/api/forms?id='+form.id))
assert.equal(visible.status,'ACTIVE')
const response={formId:form.id,questionId:visible.questions[0].id,value:'Remoto'}
await docente('/api/responses',{method:'POST',json:{responses:[response]}})
await docente('/api/responses',{method:'POST',status:409,json:{responses:[response]}})
const stat=await data(await admin('/api/admin/responses/'+form.id+'/statistics'))
assert.ok(stat.some(question=>question.totalResponses===1))
const csv=await (await admin('/api/admin/responses/'+form.id+'/export?format=csv&includePersonalData=false')).text()
assert.match(csv,/Remoto/)
assert.doesNotMatch(csv,/docente@example\.test/)
console.log('OK criação, publicação, resposta condicional, análise e CSV')
const cert=(await data(await docente('/api/certificates'))).find(item=>item.formTitle===form.title)
assert.ok(cert)
const pdf=await docente('/api/certificates/'+cert.id+'/download')
assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString(),'%PDF-')
assert.match(await (await visitor('/')).text(),/Avalia/)
console.log('OK certificado PDF e home')
