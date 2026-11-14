const assert=require("node:assert/strict");
const fs=require("node:fs"),http=require("node:http"),path=require("node:path"),os=require("node:os");
let pw;
try{pw=require(process.env.PLAYWRIGHT_MODULE||"playwright");}
catch{pw=require(path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));}
const root=path.resolve(__dirname,"..");
const screenshots=process.env.SCREENSHOT_DIR||path.join(os.tmpdir(),"psiq-revision-sabados");
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  try{res.setHeader("Content-Type",file.endsWith(".html")?"text/html":file.endsWith(".js")?"text/javascript":file.endsWith(".png")?"image/png":"application/json");res.end(fs.readFileSync(file));}
  catch{res.writeHead(404).end();}
});
const users=[
  {id:"admin",nombre:"Admin de prueba",rol:"admin",gestionaJornadasEspeciales:true},
  {id:"valentina",nombre:"Operadora de prueba",rol:"asistente",gestionaJornadasEspeciales:true},
  {id:"otro",nombre:"Otro asistente",rol:"asistente",gestionaJornadasEspeciales:false},
  {id:"p1",nombre:"Profesional de prueba",rol:"profesional",gestionaJornadasEspeciales:false},
  {id:"p2",nombre:"Otro profesional",rol:"profesional",gestionaJornadasEspeciales:false}
];
const modalSelector='div[style*="z-index: 100"]';
async function main(){
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const browser=await pw.chromium.launch({executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
  let cases=0;
  try{
    for(const device of [null,"iPhone 13","Pixel 5"])for(const id of ["admin","valentina","otro","p1"]){
      const context=await browser.newContext({...(device?pw.devices[device]:{viewport:{width:1365,height:900}}),timezoneId:"America/Bogota"});
      const page=await context.newPage(),errors=[],calls=[];let reservas=[];
      page.setDefaultTimeout(5000);page.on("pageerror",e=>errors.push(e.message));
      await context.route("**/*",async route=>{
        const url=new URL(route.request().url());
        if(url.hostname==="127.0.0.1"){await route.continue();return;}
        if(url.hostname!=="script.google.com"){await route.abort();return;}
        const q=Object.fromEntries(url.searchParams);calls.push(q.action);
        if(q.action==="getAgenda"){
          const d=new Date(q.desde+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+5);const fecha=d.toISOString().slice(0,10);
          reservas=[-2,0,8,10].map((franja,i)=>({id:"R"+i,consultorio:0,userId:franja===10?"p2":"p1",fecha,franja,duracion:60,nota:"",estado:franja===10?"cancelada":"confirmada"}));
        }
        const result=q.action==="login"?{ok:true,user:users.find(u=>u.id===id),users,token:"sesion-ficticia"}
          :q.action==="getAgenda"?{ok:true,reservas,bloqueos:[],version:"1"}
          :q.action==="getReservas"?{ok:true,reservas,version:"1"}
          :q.action==="getBloqueos"?{ok:true,bloqueos:[],version:"1"}
          :q.action==="getAgendaVersion"?{ok:true,version:"1"}:{ok:false,error:"Accion no prevista en la prueba"};
        await route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(result)});
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
      await page.getByPlaceholder("tu ID").fill(id);await page.locator("input[type=password]").fill("prueba");
      await page.getByRole("button",{name:"Entrar",exact:true}).click();
      await page.getByRole("button",{name:"Mis reservas",exact:true}).waitFor();
      if(device)await page.getByRole("button",{name:/^Sáb /}).click();
      if(id==="valentina"){
        fs.mkdirSync(screenshots,{recursive:true});
        await page.screenshot({path:path.join(screenshots,`${device||"escritorio"}-agenda.png`),fullPage:true});
      }
      const allowed=id==="admin"||id==="valentina",modal=page.locator(modalSelector);
      for(const hora of ["07:00","12:00","13:00"]){
        const row=page.locator("tbody tr").filter({hasText:hora}).first();
        const occupied=row.locator("td.special").filter({hasText:hora==="13:00"?"Otro profesional":"Profesional de prueba"}).first();
        await occupied.click();await modal.waitFor();
        assert.equal(await modal.getByRole("button",{name:/Guardar|Cancelar|Copiar|Eliminar/}).count()>0,allowed);
        await modal.getByRole("button",{name:"Cerrar",exact:true}).click();
        if(allowed){
          await row.locator("td.special.available").first().click();await modal.waitFor();
          const fields=modal.locator("select");
          assert.equal(await fields.nth(1).inputValue(),String(hora==="07:00"?-2:hora==="12:00"?8:10));
          const ends=await fields.nth(2).locator("option").evaluateAll(ns=>ns.map(n=>Number(n.value)));
          assert.ok(ends.length&&ends.every(n=>n%2===0));
          if(hora==="07:00")assert.deepEqual(ends,[0]);
          if(id==="valentina"&&hora==="12:00")await page.screenshot({path:path.join(screenshots,`${device||"escritorio"}-modal.png`)});
          await modal.getByRole("button",{name:"Cancelar",exact:true}).click();
        }else assert.equal(await occupied.getAttribute("draggable"),"false");
      }
      const ordinary=page.locator("tbody tr").filter({hasText:"08:00"}).first().locator("td.reserved").first();
      await ordinary.click();assert.equal(await modal.getByRole("button",{name:"Guardar",exact:true}).count(),1);
      await modal.getByRole("button",{name:"Cerrar",exact:true}).click();
      await page.getByRole("button",{name:"Semana",exact:true}).click();
      assert.ok(await page.locator("td.special").count()>0);
      await page.getByRole("button",{name:"Todos los consultorios",exact:true}).click();
      assert.ok(await page.locator("td.special").count()>0);
      if(id==="p1"){
        await page.getByRole("button",{name:"Mis reservas",exact:true}).click();
        await page.locator(".list-card").filter({hasText:"07:00"}).first().waitFor();
        assert.equal(await page.locator(".list-card").filter({hasText:"07:00"}).getByRole("button",{name:/Cancelar|Eliminar/}).count(),0);
      }
      const width=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
      assert.ok(width.document<=width.viewport,JSON.stringify(width));assert.deepEqual(errors,[]);
      assert.equal(calls.some(a=>/^(crear|mover|copiar|editar|eliminar|cambiar)/.test(a)),false);
      console.log(`OK ${device||"escritorio"} ${id}: franjas nuevas, permisos, formularios y vistas`);cases++;await context.close();
    }
    console.log(`${cases} casos de interfaz de sabados correctos; datos ficticios, sin escrituras reales.`);
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
