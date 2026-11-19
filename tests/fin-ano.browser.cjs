const assert=require("node:assert/strict");
const fs=require("node:fs"),http=require("node:http"),path=require("node:path"),os=require("node:os"),vm=require("node:vm");
let pw;
try{pw=require(process.env.PLAYWRIGHT_MODULE||"playwright");}
catch{pw=require(path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));}
const root=path.resolve(__dirname,".."),html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const source=html.match(/<script type="text\/babel"[^>]*>([\s\S]*?)<\/script>/)[1];
require(path.join(root,"vendor/babel.min.js")).transform(source,{presets:["env","react"]});
const helpers=vm.createContext({Date,Number,String,Array,Math});
vm.runInContext(source.slice(source.indexOf("function getWeekDates"),source.indexOf("async function api(")),helpers);
for(const [instant,expected] of [
  ["2026-11-19T15:00:00Z",true],["2027-01-10T23:59:59Z",true],
  ["2027-01-11T04:59:59.999Z",true],["2027-01-11T05:00:00Z",false],["2027-02-01T00:00:00Z",false]
])assert.equal(helpers.avisoFinAnoVigente(Date.parse(instant)),expected,instant);
const bogota=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Bogota",year:"numeric",month:"2-digit",day:"2-digit"});
assert.equal(bogota.format(new Date("2027-01-11T04:59:59Z")),"2027-01-10");
assert.equal(bogota.format(new Date("2027-01-11T05:00:00Z")),"2027-01-11");
for(const [date,expected] of [["2026-12-22",false],["2026-12-23",true],["2027-01-02",true],["2027-01-03",true],["2027-01-10",true],["2027-01-11",false]]){
  assert.equal(helpers.fechaConRecordatorioFinAno(date),expected,date);
}
console.log("OK sintaxis Babel y limites inclusivos de fechas; retiro a medianoche de America/Bogota");
const screenshots=process.env.SCREENSHOT_DIR||path.join(os.tmpdir(),"psiq-revision-fin-ano");
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  try{res.setHeader("Content-Type",file.endsWith(".html")?"text/html":file.endsWith(".js")?"text/javascript":file.endsWith(".png")?"image/png":"application/json");res.end(fs.readFileSync(file));}
  catch{res.writeHead(404).end();}
});
const users=[
  {id:"admin",nombre:"Admin de prueba",rol:"admin",gestionaJornadasEspeciales:true},
  {id:"valentina",nombre:"Operadora de prueba",rol:"asistente",gestionaJornadasEspeciales:true},
  {id:"socio",nombre:"Socio de prueba",rol:"socio",gestionaJornadasEspeciales:false},
  {id:"p1",nombre:"Profesional de prueba",rol:"profesional",gestionaJornadasEspeciales:false}
];
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(browser,{device=null,id="valentina",now="2026-12-21T15:00:00Z",zone="America/Bogota",viewport=null}={}){
  const context=await browser.newContext({...(device?pw.devices[device]:{viewport:viewport||{width:1365,height:900}}),timezoneId:zone,serviceWorkers:"block"});
  const page=await context.newPage(),calls=[],errors=[],reservas=[];
  page.setDefaultTimeout(5000);page.on("pageerror",e=>errors.push(e.message));
  await page.clock.install({time:new Date(now)});
  await context.route("**/*",async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==="127.0.0.1"){await route.continue();return;}
    if(url.hostname!=="script.google.com"){await route.abort();return;}
    const q=Object.fromEntries(url.searchParams);calls.push(q);let result;
    if(q.action==="login")result={ok:true,user:users.find(u=>u.id===id),users,token:"sesion-ficticia"};
    else if(q.action==="getAgenda")result={ok:true,reservas:reservas.filter(r=>r.fecha>=q.desde&&r.fecha<=q.hasta),bloqueos:[],version:"1"};
    else if(q.action==="getReservas")result={ok:true,reservas,bloqueos:[],version:"1"};
    else if(q.action==="getBloqueos")result={ok:true,bloqueos:[],version:"1"};
    else if(q.action==="getAgendaVersion")result={ok:true,version:"1"};
    else if(q.action==="crearReserva"){
      const item={id:"R"+(reservas.length+1),consultorio:Number(q.consultorio),userId:q.targetUserId||id,fecha:q.fecha,franja:Number(q.franja),duracion:Number(q.duracion),nota:"",estado:"confirmada"};
      reservas.push(item);result={ok:true,id:item.id};
    }else result={ok:false,error:"Accion no prevista en la prueba"};
    await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(result)});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await page.getByPlaceholder("tu ID").fill(id);await page.locator("input[type=password]").fill("prueba");
  await page.getByRole("button",{name:"Entrar",exact:true}).click();
  await page.getByRole("button",{name:"Mis reservas",exact:true}).waitFor();
  return {page,context,calls,errors,reservas,modal:page.locator('div[style*="z-index: 100"]'),close:()=>context.close()};
}
async function openDate(f,date){
  await f.page.getByRole("button",{name:"Semana",exact:true}).click();
  const dates=helpers.getWeekDates(new Date(date+"T12:00:00")),monday=helpers.dateKey(dates[0]);
  const current=f.calls.filter(q=>q.action==="getAgenda").at(-1).desde;
  const count=Math.round((Date.parse(monday+"T12:00:00Z")-Date.parse(current+"T12:00:00Z"))/604800000);
  for(let i=0;i<Math.abs(count);i++){
    await Promise.all([
      f.page.waitForResponse(r=>r.url().includes("action=getAgenda&")),
      f.page.getByRole("button",{name:count>0?/Siguiente/:/Anterior/}).click()
    ]);
  }
  await wait(60);
  const day=(new Date(date+"T12:00:00Z").getUTCDay()+6)%7,hour=day>=5?"08:00":"08:30";
  const row=f.page.locator("tbody tr").filter({hasText:new RegExp("^"+hour)}).first();
  await row.locator("td.agenda-cell").nth(day).click();await f.modal.waitFor();
}
async function checkLayout(page){
  const layout=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth,notices:[...document.querySelectorAll(".year-end-notice,.year-end-reminder")].map(n=>({width:n.clientWidth,scroll:n.scrollWidth}))}));
  assert.ok(layout.document<=layout.viewport,JSON.stringify(layout));
  layout.notices.forEach(n=>assert.ok(n.scroll<=n.width,JSON.stringify(n)));
}
async function main(){
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const browser=await pw.chromium.launch({executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
  let cases=0;
  try{
    for(const device of [null,"iPhone 13","Pixel 5"])for(const id of ["admin","valentina","socio","p1"]){
      const f=await fixture(browser,{device,id}),notice=f.page.getByRole("region",{name:"Atención de fin de año"});
      await notice.waitFor();
      assert.equal((await notice.locator("li").allTextContents()).join("\n"),"Cierre: del 23 de diciembre de 2026 al 2 de enero de 2027.\nReapertura: lunes 4 de enero de 2027.\nRegreso de Valentina: lunes 11 de enero de 2027.");
      const calls=f.calls.length;await notice.locator("summary").click();
      await notice.getByText("Del 4 al 10 de enero, Valentina seguirá de vacaciones. Durante los horarios habilitados, podrán gestionar sus reservas directamente desde la app.",{exact:true}).waitFor();
      assert.equal(f.calls.length,calls);await checkLayout(f.page);
      const n=await notice.boundingBox(),calendar=await f.page.locator(".agenda-table").first().boundingBox();
      assert.ok(n.y+n.height<=calendar.y);
      if(id==="valentina"){
        await notice.locator("summary").click();fs.mkdirSync(screenshots,{recursive:true});
        await f.page.screenshot({path:path.join(screenshots,`${device||"escritorio"}-agenda.png`)});
      }
      await f.page.getByRole("button",{name:"Semana",exact:true}).click();await notice.waitFor();await checkLayout(f.page);
      await f.page.getByRole("button",{name:"Mis reservas",exact:true}).click();await notice.waitFor({state:"detached"});
      if(id!=="socio"){
        await openDate(f,"2026-12-23");await f.page.getByRole("note",{name:"Recordatorio de fin de año"}).waitFor();await checkLayout(f.page);
        if(id!=="p1")await f.modal.locator("select").first().selectOption("p1");
        if(id==="valentina")await f.page.screenshot({path:path.join(screenshots,`${device||"escritorio"}-formulario.png`)});
        await f.modal.getByRole("button",{name:"Reservar",exact:true}).click();await f.modal.waitFor({state:"detached"});
        await f.page.locator("td.reserved").first().waitFor();
        const writes=f.calls.filter(q=>q.action==="crearReserva");assert.equal(writes.length,1);assert.equal(writes[0].fecha,"2026-12-23");assert.ok(writes[0].operationId);
      }
      assert.deepEqual(f.errors,[]);console.log(`OK ${device||"escritorio"} ${id}: aviso, detalles, vistas y gestion sin bloqueo`);cases++;await f.close();
    }
    for(const date of ["2026-12-22","2026-12-23","2027-01-02","2027-01-03","2027-01-10","2027-01-11"]){
      const f=await fixture(browser,{now:date+"T15:00:00Z"});await openDate(f,date);
      assert.equal(await f.page.getByRole("note",{name:"Recordatorio de fin de año"}).count(),helpers.fechaConRecordatorioFinAno(date)&&helpers.avisoFinAnoVigente(Date.parse(date+"T15:00:00Z"))?1:0);
      assert.equal(await f.modal.getByRole("button",{name:"Reservar",exact:true}).count(),1);
      assert.equal(f.calls.some(q=>q.action==="crearReserva"),false);assert.deepEqual(f.errors,[]);
      console.log(`OK recordatorio dentro/fuera del periodo: ${date}`);cases++;await f.close();
    }
    for(const mode of ["temporizador","visibilitychange","pageshow"]){
      const f=await fixture(browser,{device:"iPhone 13",now:"2027-01-11T04:59:50Z",zone:"Asia/Tokyo"});
      const notice=f.page.getByRole("region",{name:"Atención de fin de año"});await notice.waitFor();
      const before=f.calls.length;
      if(mode==="temporizador")await f.page.clock.runFor(11000);
      else{
        await f.page.clock.setSystemTime(new Date("2027-01-11T05:00:01Z"));
        await f.page.evaluate(type=>type==="pageshow"?window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})):document.dispatchEvent(new Event("visibilitychange")),mode);
      }
      await notice.waitFor({state:"detached"});assert.deepEqual(f.errors,[]);
      await wait(80);
      assert.ok(f.calls.length-before<=1);
      if(mode==="temporizador")assert.equal(f.calls.length,before);
      assert.equal(f.calls.some(q=>!['login','getAgenda','getAgendaVersion'].includes(q.action)),false);
      console.log(`OK retiro America/Bogota por ${mode}, con equipo en otra zona horaria`);cases++;await f.close();
    }
    const f=await fixture(browser,{now:"2027-01-11T05:00:00Z",zone:"America/Los_Angeles"});
    assert.equal(await f.page.getByRole("region",{name:"Atención de fin de año"}).count(),0);await f.close();cases++;
    {
      const narrow=await fixture(browser,{viewport:{width:320,height:568}});
      await checkLayout(narrow.page);await openDate(narrow,"2026-12-23");await checkLayout(narrow.page);
      const card=narrow.modal.locator(":scope > div");
      await narrow.page.setViewportSize({width:320,height:400});await wait(80);
      const dimensions=await card.evaluate(n=>({width:n.clientWidth,scroll:n.scrollWidth,height:n.clientHeight,total:n.scrollHeight,overflow:getComputedStyle(n).overflowY}));
      assert.ok(dimensions.scroll<=dimensions.width);assert.equal(dimensions.overflow,"auto");assert.ok(dimensions.total>dimensions.height);
      await narrow.modal.locator("select").first().selectOption("p1");
      const button=narrow.modal.getByRole("button",{name:"Reservar",exact:true});await button.scrollIntoViewIfNeeded();
      const box=await button.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=400);
      fs.mkdirSync(screenshots,{recursive:true});await narrow.page.screenshot({path:path.join(screenshots,"movil-320-formulario.png")});
      await button.click();await narrow.modal.waitFor({state:"detached"});assert.equal(narrow.reservas.length,1);
      assert.deepEqual(narrow.errors,[]);console.log("OK movil 320x568/400: texto ajustado, scroll interno y guardar accesible");cases++;await narrow.close();
    }
    {
      const opened=await fixture(browser,{now:"2027-01-10T15:00:00Z"});await openDate(opened,"2027-01-10");
      await opened.page.getByRole("note",{name:"Recordatorio de fin de año"}).waitFor();
      await opened.page.clock.setSystemTime(new Date("2027-01-11T05:00:01Z"));
      await opened.page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
      await opened.page.getByRole("note",{name:"Recordatorio de fin de año"}).waitFor({state:"detached"});
      await opened.modal.waitFor();await opened.modal.locator("select").first().selectOption("p1");
      assert.equal(await opened.modal.getByRole("button",{name:"Reservar",exact:true}).isEnabled(),true);
      assert.deepEqual(opened.errors,[]);console.log("OK retiro con formulario abierto: conserva los campos y permite gestionar");cases++;await opened.close();
    }
    console.log(`${cases} casos de navegador correctos. Datos ficticios, sin consultas ni escrituras reales en Apps Script. Chrome emulado, no Safari/telefonos fisicos.`);
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
