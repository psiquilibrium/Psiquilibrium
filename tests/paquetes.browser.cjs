const assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os');
const {randomUUID}=require('node:crypto');
const {fixture}=require('./horarios.test.cjs');
let pw;try{pw=require('playwright');}catch{pw=require(path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}
async function run(browser,device){
  const ctx=await browser.newContext(device==='320'?{viewport:{width:320,height:740},isMobile:true,hasTouch:true,timezoneId:'America/Bogota'}:device?{...pw.devices[device],timezoneId:'America/Bogota'}:{viewport:{width:1280,height:900},timezoneId:'America/Bogota'});
  const page=await ctx.newPage(),f=fixture(),api=f.ctx,token=f.tokens.valentina,errors=[],calls=[];
  const fecha=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota'}).format(new Date());
  const vence=new Date(Date.parse(fecha+'T12:00:00Z')+90*86400000).toISOString().slice(0,10);
  const read=()=>api.getCuadre({fecha,servicio:fecha},token);
  const post=b=>{const x=api.registrarCuadre({operationId:'op_'+randomUUID(),version:read().version,asiento:{fecha,...b}},token);assert.equal(x.ok,true,x.error);return x;};
  f.reserva('HORA',fecha,2);f.reserva('MEDIA',fecha,4,30);
  post({tipo:'apertura',base:200000,inicial:100000});
  const primero=post({tipo:'paqueteAlta',userId:'p1',saldoInicial:true,motivo:'Saldo validado',paquete:{minutos:30,inicio:fecha,vencimiento:vence}}).paqueteId;
  let perder=false;
  try{
    await ctx.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.hostname==='agenda.test'){
        const archivo=u.pathname.slice(1)||'index.html';
        if(!['index.html','manifest.webmanifest','icons/apple-touch-icon.png','vendor/react.production.min.js','vendor/react-dom.production.min.js','vendor/babel.min.js'].includes(archivo))return route.abort();
        return route.fulfill({path:path.join(__dirname,'..',archivo),contentType:archivo.endsWith('.js')?'text/javascript':archivo.endsWith('.html')?'text/html':undefined});
      }
      if(u.hostname!=='script.google.com')return route.abort();
      const q=req.method()==='POST'?JSON.parse(req.postData()):Object.fromEntries(u.searchParams);calls.push(q.action);
      let r;
      if(q.action==='login')r=api.login(q);
      else if(q.action==='getAgenda')r={ok:true,reservas:[],bloqueos:[],version:'v1'};
      else if(q.action==='getAgendaVersion')r={ok:true,version:'v1'};
      else if(q.action==='getCuadre')r=api.getCuadre(q,q.token);
      else if(q.action==='registrarCuadre'){
        r=api.registrarCuadre(q,q.token);
        if(perder&&q.asiento.tipo==='paquete'){perder=false;return route.abort();}
      }else throw new Error('Solicitud inesperada '+q.action);
      return route.fulfill({json:r});
    });
    page.on('dialog',d=>d.accept());page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://agenda.test');await page.getByPlaceholder('tu ID').fill('valentina');await page.locator('input[type=password]').fill('prueba');await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByRole('button',{name:'Cobros',exact:true}).click();
    const submit=page.locator('.caja-acciones button[type=submit]');
    const revisar=async()=>{await page.getByRole('tab',{name:/Arriendos/}).click();await page.getByRole('button',{name:'Revisar',exact:true}).first().click();await page.getByLabel('Valor reservado (COP)').fill('100000');await page.getByLabel('Usar paquete',{exact:true}).check();};
    await revisar();await page.getByLabel('Cargo en dinero por minutos sin cubrir (COP)').fill('50000');
    await submit.click();await page.getByText('Movimiento registrado.',{exact:true}).waitFor();
    assert.equal(read().totales.pendiente,50000);assert.equal(read().paquetes[0].saldo,0);assert.equal(read().totales.transferencia,0);
    await page.getByLabel('Operación',{exact:true}).selectOption('reverso');await page.getByLabel('Concepto o justificación (sin datos de pacientes)').fill('Reversión de prueba A');await submit.click();
    await page.getByText('Movimiento registrado.',{exact:true}).waitFor();
    await revisar();
    await page.getByRole('button',{name:'Comprar otro paquete',exact:true}).click();
    assert.equal(await page.getByLabel('Profesional',{exact:true}).inputValue(),'p1');
    await page.getByLabel('Horas del paquete',{exact:true}).fill('5');await page.getByLabel('Vencimiento del paquete',{exact:true}).fill(vence);
    await page.getByLabel('Efectivo (COP)',{exact:true}).fill('0');await page.getByLabel('Transferencia (COP)',{exact:true}).fill('200000');
    await page.getByLabel('Concepto o justificación (sin datos de pacientes)').fill('Compra para completar reserva');
    perder=true;await submit.click();await page.getByText(/No se confirmó el resultado/).waitFor();
    await page.reload();await page.getByRole('button',{name:'Cobros',exact:true}).waitFor();
    await page.getByRole('button',{name:'Cobros',exact:true}).click();await page.getByRole('button',{name:'Verificar operación',exact:true}).click();
    await page.getByText(/Paquete registrado. Revisa el reparto/).waitFor();
    assert.equal(await page.getByLabel('Profesional',{exact:true}).inputValue(),'p1');
    assert.equal(await page.getByLabel('Reserva',{exact:true}).inputValue(),'HORA');
    assert.equal(await page.getByLabel('Minutos de '+primero,{exact:true}).inputValue(),'30');
    const nuevo=read().paquetes.find(x=>x.id!==primero);
    assert.equal(await page.getByLabel('Minutos de '+nuevo.id,{exact:true}).inputValue(),'30');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(os.tmpdir(),'paquetes-reparto-'+(device||'escritorio')+'.png'),fullPage:true});
    await submit.click();await page.getByText('Movimiento registrado.',{exact:true}).waitFor();
    assert.equal(read().totales.pendiente,0);assert.equal(read().paquetes.find(x=>x.id===nuevo.id).saldo,270);
    assert.equal(read().totales.transferencia,200000);assert.equal(read().movimientos.filter(x=>x.tipo==='paquete').length,1);
    const n=calls.filter(a=>a==='getCuadre').length;
    await page.getByRole('tab',{name:'Paquetes',exact:true}).click();await page.getByLabel('Profesional de paquetes').selectOption('p1');
    await page.getByText('4 h 30 min',{exact:true}).waitFor();
    assert.equal(calls.filter(a=>a==='getCuadre').length,n);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(os.tmpdir(),'paquetes-saldo-'+(device||'escritorio')+'.png'),fullPage:true});
    await page.getByRole('button',{name:'Configurar vigencia',exact:true}).click();
    await page.getByLabel('Vigencia predeterminada (días)').fill('45');await page.getByLabel('Concepto o justificación (sin datos de pacientes)').fill('Vigencia acordada');await submit.click();
    await page.getByText(/Vigencia predeterminada: 45 días/).waitFor();
    assert.equal(read().paquetes.find(p=>p.id===nuevo.id).vencimiento,vence);
    await page.getByRole('button',{name:'Registrar horas sin ingreso',exact:true}).click();
    await page.getByLabel('Saldo inicial revisado y validado; sin ingreso de dinero').check();
    await page.getByLabel('Horas del paquete',{exact:true}).fill('1');await page.getByLabel('Minutos adicionales',{exact:true}).fill('15');
    await page.getByLabel('Vencimiento del paquete',{exact:true}).fill(vence);
    await page.getByLabel('Concepto o justificación (sin datos de pacientes)').fill('Saldo inicial revisado');await submit.click();
    await page.getByText('1 h 15 min',{exact:true}).first().waitFor();
    assert.equal(read().totales.transferencia,200000);assert.equal(read().totales.efectivo,0);
    const legado=post({tipo:'paquete',userId:'p1',efectivo:10000,transferencia:0,motivo:'Pago anterior sin horas'});
    await page.getByRole('button',{name:'Actualizar cuadre',exact:true}).click();
    await page.getByRole('button',{name:'Registrar horas sin ingreso',exact:true}).click();
    await page.getByLabel('Origen de las horas',{exact:true}).selectOption('pago');await page.getByLabel('Pago de paquete existente',{exact:true}).selectOption(legado.id);
    await page.getByLabel('Horas del paquete',{exact:true}).fill('2');await page.getByLabel('Concepto o justificación (sin datos de pacientes)').fill('Vincular pago confirmado');await submit.click();
    await page.getByText('2 h 0 min',{exact:true}).first().waitFor();
    assert.equal(read().totales.efectivo,10000);assert.equal(read().totales.transferencia,200000);
    assert.equal(read().paquetes.filter(p=>p.compra===legado.id).length,1);
    const saldoAntes=read().paquetes.reduce((s,p)=>s+p.saldo,0);
    await page.getByRole('tab',{name:/Arriendos/}).click();await page.getByRole('button',{name:'Revisar',exact:true}).nth(1).click();
    await page.getByLabel('Valor reservado (COP)').fill('100000');await page.getByLabel('Criterio confirmado',{exact:true}).selectOption('tardia');
    const ayer=new Date(Date.parse(fecha+'T12:00:00Z')-86400000).toISOString().slice(0,10);
    await page.getByLabel('Aviso recibido (Bogotá)').fill(ayer+'T14:30');await page.getByLabel('Usar paquete',{exact:true}).check();
    await page.getByLabel('Concepto o justificación (sin datos de pacientes)').fill('Cancelación tardía revisada');await submit.click();
    await page.getByText('Movimiento registrado.',{exact:true}).waitFor();
    assert.equal(read().paquetes.reduce((s,p)=>s+p.saldo,0),saldoAntes-15);assert.equal(read().totales.pendiente,0);
    await page.getByLabel('Operación',{exact:true}).selectOption('reverso');await page.getByLabel('Concepto o justificación (sin datos de pacientes)').fill('Corregir penalización');await submit.click();
    await page.getByText('Movimiento registrado.',{exact:true}).waitFor();
    assert.equal(read().paquetes.reduce((s,p)=>s+p.saldo,0),saldoAntes);
    const descarga=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar CSV',exact:true}).click();
    assert.ok(require('node:fs').readFileSync(await (await descarga).path(),'utf8').includes('Minutos consumidos'));
    assert.deepEqual(errors,[]);
    console.log('OK paquetes',device||'escritorio','A/B, compra con respuesta perdida, recarga, reparto conservado, saldo, sin consultas adicionales ni desbordamientos');
  }catch(err){await page.screenshot({path:path.join(os.tmpdir(),'paquetes-error.png'),fullPage:true});throw err;}
  finally{await ctx.close();}
}
(async()=>{const browser=await pw.chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});try{for(const device of [null,'iPhone 13','Pixel 5','320'])await run(browser,device);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
