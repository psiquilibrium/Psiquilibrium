const assert=require("node:assert/strict");
const {fixture}=require("./horarios.test.cjs");
const {ctx,tokens,sheets}=fixture();
const api=(action,token,params={},post=true)=>JSON.parse(ctx.handle(post?
  {postData:{contents:JSON.stringify({action,token,...params})}}:{parameter:{action,token,...params}}).text);
const leer=(token,id="p1")=>api("getTelefonoProfesional",token,{profesionalId:id});
const editar=(id,permisos)=>ctx.editarUsuario({id,nombre:"Recepción",rol:"asistente",...permisos},tokens.admin);
assert.equal(api("getMiPerfil",tokens.p1).telefono,"");
assert.equal(api("guardarMiTelefono",tokens.p1,{telefono:"+57 300-123-4567",id:"p2",rol:"admin",consultaTelefonos:true}).telefono,"+573001234567");
assert.equal(sheets.Usuarios.values.find(r=>r[0]==="p1")[9],"+573001234567");
assert.equal(api("getMiPerfil",tokens.p2,{id:"p1"}).telefono,"");
assert.equal(leer(tokens.p2).ok,false);
assert.equal(api("guardarMiTelefono",tokens.admin,{telefono:"1234567"}).ok,false);
assert.equal(api("guardarMiTelefono",tokens.p1,{telefono:"=1+1"}).ok,false);
assert.equal(api("guardarMiTelefono",tokens.p1,{telefono:""},false).ok,false);
assert.equal(leer(tokens.admin).telefono,"+573001234567");
assert.equal(leer(tokens.valentina).ok,false);
for(const tipo of ["gestionaCobros","gestionaJornadasEspeciales"]){
  assert.equal(editar("otro",{gestionaCobros:false,gestionaJornadasEspeciales:false,[tipo]:true}).ok,true);
  assert.equal(leer(tokens.otro).ok,false);
}
assert.equal(editar("otro",{consultaTelefonos:true}).ok,true);
assert.equal(leer(tokens.otro).telefono,"+573001234567");
assert.equal(api("guardarMiTelefono",tokens.p1,{telefono:"+44 (20) 1234 5678"}).telefono,"+442012345678");
assert.equal(leer(tokens.otro).telefono,"+442012345678");
assert.equal(editar("otro",{consultaTelefonos:false}).ok,true);
assert.equal(leer(tokens.otro).ok,false);
assert.equal(ctx.actorAgendaVerificado(tokens.otro).especiales,true);
for(const [action,token,params] of [
  ["login",null,{userId:"p1",password:"prueba"}],["getUsuariosAdmin",tokens.admin,{}],
  ["getAuditoria",tokens.admin,{}],["getAgenda",tokens.admin,{desde:"2026-11-08",hasta:"2026-11-14"}]
]){
  assert.ok(!JSON.stringify(api(action,token,params)).includes("+442012345678"),action);
}
assert.equal(api("guardarMiTelefono",tokens.p1,{telefono:""}).telefono,"");
assert.equal(leer(tokens.admin).telefono,"");
const delegado=(token,telefono,extra={})=>api("guardarTelefonoProfesional",token,{profesionalId:"p1",telefono,...extra});
assert.equal(editar("otro",{consultaTelefonos:true,editaTelefonos:false}).ok,true);
assert.equal(leer(tokens.otro).puedeEditar,false);
assert.equal(delegado(tokens.otro,"1234567").puedeEditar,false);
assert.equal(editar("otro",{consultaTelefonos:false,editaTelefonos:true}).ok,true);
assert.equal(delegado(tokens.otro,"1234567").consultaTelefonos,false);
assert.equal(editar("otro",{consultaTelefonos:true}).ok,true);
assert.equal(leer(tokens.otro).puedeEditar,true);
const p1=sheets.Usuarios.values.find(r=>r[0]==="p1");
const campos=p1.slice(0,9);
assert.equal(delegado(tokens.otro,"+57 300 1234567",{nombre:"Intruso",correo:"otro@example.test",rol:"admin"}).ok,true);
assert.equal(delegado(tokens.admin,"+44 2012345678").ok,true);
assert.equal(delegado(tokens.admin,"+442012345678").ok,true);
assert.equal(delegado(tokens.admin,"").ok,true);
assert.deepEqual(p1.slice(0,9),campos);
const eventos=api("getAuditoria",tokens.admin).eventos.filter(e=>e.elementoId==="p1"&&e.resumen.includes("el teléfono de"));
assert.deepEqual(eventos.map(e=>[e.userId,e.resumen.split(" ")[0]]),[["admin","quitó"],["admin","actualizó"],["otro","agregó"]]);
assert.ok(eventos.every(e=>!e.antes&&!e.despues&&!/573001234567|442012345678/.test(e.resumen)));
assert.equal(editar("otro",{editaTelefonos:false}).ok,true);
assert.equal(delegado(tokens.otro,"3001234567").puedeEditar,false);
assert.equal(leer(tokens.otro).ok,true);
assert.equal(api("guardarTelefonoProfesional",tokens.admin,{profesionalId:"p1",telefono:"1234567"},false).ok,false);
const auditoria=ctx.registrarAuditoria;
ctx.registrarAuditoria=()=>false;
assert.equal(delegado(tokens.admin,"3001234567").ok,false);
assert.equal(leer(tokens.admin).telefono,"");
ctx.registrarAuditoria=auditoria;
console.log("OK teléfonos: prefijo literal, titular, alta/cambio/borrado, privacidad y permisos vigentes independientes");
