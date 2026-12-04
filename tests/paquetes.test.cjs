const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {fixture}=require('./horarios.test.cjs');
function entorno(){
  const f=fixture(),api=f.ctx,token=f.tokens.valentina,fecha='2026-11-05';
  f.reserva('HORA',fecha,2);f.reserva('MEDIA',fecha,4,30);f.reserva('OTRA',fecha,6);
  const read=()=>api.getCuadre({fecha,servicio:fecha},token);
  const packet=b=>({operationId:'op_'+randomUUID(),version:read().version,asiento:{fecha,...b}});
  const post=(b,t=token)=>api.registrarCuadre(b,t);
  const good=b=>{const q=packet(b),x=post(q);assert.equal(x.ok,true,x.error);return x;};
  good({tipo:'apertura',inicial:100000,base:200000});
  const alta=(minutos,extra={})=>good({tipo:'paqueteAlta',userId:'p1',saldoInicial:true,motivo:'Saldo inicial validado',paquete:{minutos,inicio:fecha,vencimiento:'2026-12-15'},...extra}).paqueteId;
  const uso=(id,reparto,extra={})=>({tipo:'liquidacion',userId:'p1',reservaId:id,servicio:fecha,reservaVersion:read().reservas.find(r=>r.id===id).version,valor:100000,regla:'ordinaria',motivo:'Liquidación revisada',usosPaquete:reparto,cargoDinero:0,...extra});
  return {f,api,token,fecha,read,packet,post,good,alta,uso};
}
{
  const e=entorno(),pk=e.alta(30),q=e.packet(e.uso('HORA',[{paqueteId:pk,minutos:30}],{cargoDinero:50000}));
  assert.equal(e.post(q).ok,true);assert.equal(e.post(q).ok,true);
  assert.equal(e.read().paquetes[0].saldo,0);assert.equal(e.read().totales.pendiente,50000);
  assert.equal(e.read().totales.efectivo,0);assert.equal(e.read().totales.transferencia,0);
  assert.equal(e.read().fichas[0].minutosDinero,30);
  assert.equal(e.f.sheets.Auditoria.values.filter(r=>r[10]==='CAJA_'+q.operationId).length,1);
  e.good({tipo:'reverso',origen:'CAJA_'+q.operationId,motivo:'Corrección de uso'});
  assert.equal(e.read().paquetes[0].saldo,30);assert.equal(e.read().totales.pendiente,0);
  console.log('OK aceptación A: 30 min de una hora, deuda sin ingreso, reintento y reversión');
}
{
  const e=entorno(),primero=e.alta(30);
  const compra=e.packet({tipo:'paquete',userId:'p1',efectivo:0,transferencia:200000,motivo:'Compra cinco horas',paquete:{minutos:300,inicio:e.fecha,vencimiento:'2026-12-31'}});
  const nuevo=e.post(compra);assert.equal(nuevo.ok,true);assert.equal(e.post(compra).paqueteId,nuevo.paqueteId);
  e.good(e.uso('HORA',[{paqueteId:primero,minutos:30},{paqueteId:nuevo.paqueteId,minutos:30}]));
  assert.equal(e.read().paquetes.find(p=>p.id===nuevo.paqueteId).saldo,270);
  assert.equal(e.read().totales.pendiente,0);assert.equal(e.read().totales.transferencia,200000);
  assert.equal(e.read().movimientos.filter(x=>x.tipo==='paquete').length,1);
  const q=e.packet(e.uso('OTRA',[{paqueteId:nuevo.paqueteId,minutos:60}]));
  e.good(e.uso('MEDIA',[{paqueteId:nuevo.paqueteId,minutos:30}]));
  assert.equal(e.post(q).rechazado,true);
  assert.equal(e.read().paquetes.find(p=>p.id===nuevo.paqueteId).saldo,240);
  assert.equal(e.post(e.packet(e.uso('OTRA',[{paqueteId:primero,minutos:1}],{cargoDinero:1}))).ok,false);
  assert.equal(e.post(e.packet(e.uso('OTRA',[{paqueteId:nuevo.paqueteId,minutos:61}]))).ok,false);
  console.log('OK aceptación B: compra única, 4 h 30 min restantes, concurrencia y sobregiro rechazados');
}
{
  const e=entorno();e.good({tipo:'paqueteConfig',dias:30,motivo:'Vigencia acordada'});
  const a=e.alta(60,{paquete:{minutos:60,inicio:e.fecha}});
  assert.equal(e.read().paquetes[0].vencimiento,'2026-12-05');
  e.good({tipo:'paqueteConfig',dias:10,motivo:'Nuevos paquetes'});
  assert.equal(e.read().paquetes[0].vencimiento,'2026-12-05');
  const b=e.alta(30,{paquete:{minutos:30,inicio:e.fecha,vencimiento:'2027-01-10'}});
  assert.equal(e.read().paquetes.find(p=>p.id===b).vencimiento,'2027-01-10');
  const vencido=e.alta(30,{paquete:{minutos:30,inicio:'2026-10-01',vencimiento:'2026-11-04'}});
  assert.equal(e.post(e.packet(e.uso('HORA',[{paqueteId:vencido,minutos:30}],{cargoDinero:50000}))).ok,false);
  e.good(e.uso('MEDIA',[{paqueteId:a,minutos:15}],{regla:'tardia',aviso:'2026-11-04T14:30'}));
  assert.equal(e.read().paquetes.find(p=>p.id===a).saldo,45);
  assert.equal(e.read().totales.pendiente,0);
  const reaplicar=e.packet(e.uso('MEDIA',[{paqueteId:a,minutos:15}],{regla:'tardia',aviso:'2026-11-04T14:30'}));
  assert.equal(e.post(reaplicar).ok,true);assert.equal(e.read().paquetes.find(p=>p.id===a).saldo,45);
  e.good(e.uso('MEDIA',[],{regla:'oportuna',aviso:'2026-11-04T13:00'}));
  assert.equal(e.read().paquetes.find(p=>p.id===a).saldo,60);
  assert.equal(e.post(e.packet(e.uso('HORA',[{paqueteId:a,minutos:30}],{cargoDinero:60000}))).ok,false);
  console.log('OK vigencia configurable/personalizada, 15 min de penalidad, reliquidación y devolución de minutos');
}
{
  const e=entorno();
  assert.equal(e.post(e.packet({tipo:'paqueteAlta',userId:'p1',saldoInicial:true,motivo:'Sin fecha',paquete:{minutos:60}})).ok,false);
  const compra=e.good({tipo:'paquete',userId:'p1',efectivo:50000,transferencia:0,motivo:'Compra anterior sin horas'});
  const pk=e.alta(120,{compraId:compra.id,saldoInicial:false});
  assert.ok(pk);assert.equal(e.read().totales.efectivo,50000);assert.equal(e.read().comprasPaquete.length,0);
  assert.equal(e.post(e.packet({tipo:'paqueteAlta',userId:'p1',compraId:compra.id,motivo:'Duplicado',paquete:{minutos:120,inicio:e.fecha,vencimiento:'2027-01-01'}})).ok,false);
  for(const actor of ['p1','socio','otro']){
    assert.equal(e.post(e.packet({tipo:'paqueteConfig',dias:10,motivo:'No permitido'}),e.f.tokens[actor]).ok,false);
    assert.equal(e.api.getCuadre({fecha:e.fecha},e.f.tokens[actor]).ok,false);
  }
  assert.equal(e.post(e.packet(e.uso('HORA',[{paqueteId:pk,minutos:-1}]))).ok,false);
  const ajeno=e.good({tipo:'paqueteAlta',userId:'p2',saldoInicial:true,motivo:'Otro profesional',paquete:{minutos:120,inicio:e.fecha,vencimiento:'2027-01-01'}}).paqueteId;
  assert.equal(e.post(e.packet(e.uso('HORA',[{paqueteId:ajeno,minutos:60}]))).ok,false);
  e.good(e.uso('HORA',[{paqueteId:pk,minutos:60}]));
  const filas=e.f.sheets.Reservas.values;filas.splice(filas.findIndex(r=>r[0]==='HORA'),1);
  assert.ok(e.read().historialPaquetes.some(x=>x.cambiosPaquete?.some(u=>u.reservaId==='HORA')));
  assert.equal(e.read().paquetes.find(x=>x.id===pk).saldo,60);
  const n=e.f.writes();e.read();assert.equal(e.f.writes(),n);
  console.log('OK pago existente sin ingreso duplicado, permisos, identidad, historial independiente y lectura sin escrituras');
}
{
  const e=entorno(),pk=e.alta(120);
  e.good(e.uso('HORA',[{paqueteId:pk,minutos:60}]));
  assert.equal(e.post(e.packet(e.uso('HORA',[],{regla:'liberada'}))).ok,false);
  const r=e.read().reservas.find(x=>x.id==='HORA');
  e.good({tipo:'prorroga',userId:'p1',reservaId:r.id,reservaVersion:r.version,servicio:e.fecha,motivo:'Prórroga registrada'});
  e.good(e.uso('HORA',[],{regla:'liberada'}));
  assert.equal(e.read().paquetes[0].saldo,120);assert.equal(e.read().totales.pendiente,0);
  e.good(e.uso('HORA',[{paqueteId:pk,minutos:60}]));
  e.good(e.uso('HORA',[],{regla:'exenta'}));
  assert.equal(e.read().paquetes[0].saldo,120);
  const c=e.good({tipo:'paqueteConfig',dias:null,motivo:'Pedir fecha siempre'});
  assert.equal(e.read().vigenciaDias,null);
  const x=e.post(e.packet({tipo:'paquete',userId:'p1',efectivo:100,transferencia:0,motivo:'Sin fecha',paquete:{minutos:60}}));
  assert.equal(x.ok,false);assert.equal(e.read().totales.efectivo,0);
  console.log('OK liberación con prórroga, exención sin consumo y compra inválida sin ingreso parcial');
}
{
  const e=entorno();e.alta(300);
  const creado=e.api.crearReserva({operationId:'op_'+randomUUID(),consultorio:1,fecha:e.fecha,franja:12,duracion:60,targetUserId:'p1'},e.token);
  assert.equal(creado.ok,true,creado.error);
  const r=e.read().reservas.find(x=>x.id===creado.id);
  assert.equal(e.api.moverReserva({id:r.id,consultorio:2,fecha:e.fecha,franja:14,expectedVersion:r.version},e.token).ok,true);
  assert.equal(e.read().paquetes[0].saldo,300);
  assert.equal(e.read().movimientos.length,2);
  console.log('OK crear y mover reservas no consumen minutos ni generan movimientos de caja');
}
