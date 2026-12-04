const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {fixture}=require("./horarios.test.cjs");
let pw;try{pw=require("playwright");}catch{pw=require(path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));}
async function run(browser,device,actor){
  const ctx=await browser.newContext(device==="compacto"?{viewport:{width:320,height:700},isMobile:true,hasTouch:true,timezoneId:"America/Bogota"}:device?{...pw.devices[device],timezoneId:"America/Bogota"}:{viewport:{width:1280,height:800},timezoneId:"America/Bogota"});
  try{
    const page=await ctx.newPage(),f=fixture(),calls=[],errors=[];let lose=false;
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Bogota"}).format(new Date());
    f.reserva("R_TEST",today,2);
    await ctx.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.hostname==="agenda.test"){
        const p=u.pathname.slice(1)||"index.html";
        if(!["index.html","manifest.webmanifest","icons/apple-touch-icon.png","vendor/react.production.min.js","vendor/react-dom.production.min.js","vendor/babel.min.js"].includes(p))return route.abort();
        return route.fulfill({path:path.join(__dirname,"..",p),contentType:p.endsWith(".js")?"text/javascript":p.endsWith(".html")?"text/html":undefined});
      }
      if(u.hostname!=="script.google.com")return route.abort();
      const q=req.method()==="POST"?JSON.parse(req.postData()):Object.fromEntries(u.searchParams);calls.push(q.action);
      let result;
      if(q.action==="login")result=f.ctx.login(q);
      else if(q.action==="getAgenda")result={ok:true,reservas:[],bloqueos:[],version:"v1"};
      else if(q.action==="getAgendaVersion")result={ok:true,version:"v1"};
      else if(q.action==="getCuadre")result=f.ctx.getCuadre(q,q.token);
      else if(q.action==="getAuditoria")result=f.ctx.getAuditoria(q,q.token);
      else if(q.action==="registrarCuadre"){
        result=f.ctx.registrarCuadre(q,q.token);
        if(lose){lose=false;return route.abort();}
      }else throw new Error("Acción inesperada "+q.action);
      return route.fulfill({json:result});
    });
    page.on("dialog",dlg=>dlg.accept());page.on("pageerror",err=>errors.push(err.message));
    await page.goto("http://agenda.test/");
    await page.getByPlaceholder("tu ID").fill(actor);await page.locator("input[type=password]").fill("prueba");
    await page.getByRole("button",{name:"Entrar",exact:true}).click();await page.getByRole("button",{name:"Semana",exact:true}).waitFor();
    assert.equal(calls.includes("getCuadre"),false);
    const tab=page.getByRole("button",{name:"Cobros",exact:true});
    if(!["valentina","admin"].includes(actor)){assert.equal(await tab.count(),0);return;}
    await tab.click();await page.getByLabel("Saldo inicial real (COP)").fill("160000");
    const submit=page.locator('.caja-acciones button[type="submit"]');
    assert.equal(await submit.textContent(),"Abrir caja");
    await submit.click();await page.getByRole("button",{name:"Revisar",exact:true}).click();
    await page.getByLabel("Valor reservado (COP)").fill("100000");
    assert.equal(await submit.textContent(),"Confirmar liquidación");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(os.tmpdir(),"psiq-caja-formulario-"+(device||"escritorio")+".png"),fullPage:true});
    await submit.click();
    await page.getByRole("tab",{name:/Arriendos/}).click();
    await page.getByText("Arriendo ordinario",{exact:true}).first().waitFor();
    await page.getByRole("tab",{name:"Registrar",exact:true}).click();
    await page.getByLabel("Operación",{exact:true}).selectOption("abono");
    assert.equal(await submit.textContent(),"Registrar abono");
    await page.getByLabel("Profesional",{exact:true}).selectOption("p1");
    await page.getByLabel("Aplicar a R_TEST").fill("40000");
    await page.getByLabel("Efectivo (COP)",{exact:true}).fill("30000");await page.getByLabel("Transferencia (COP)",{exact:true}).fill("10000");
    lose=true;await submit.click();await page.getByText(/No se confirmó el resultado/).waitFor();
    await page.getByRole("button",{name:"Agenda",exact:true}).click();await tab.click();
    await page.getByRole("button",{name:"Verificar operación"}).click();await page.getByText("Movimiento registrado.").waitFor();
    await page.getByRole("button",{name:"Revisar",exact:true}).waitFor();
    const diario=f.ctx.getCuadre({fecha:today},f.tokens[actor]);assert.equal(diario.movimientos.length,3);assert.equal(diario.totales.esperado,190000);
    const dl=page.waitForEvent("download");await page.getByRole("button",{name:"Exportar CSV"}).click();
    assert.ok(fs.readFileSync(await (await dl).path(),"utf8").includes("R_TEST"));
    await page.getByRole("tab",{name:"Registrar",exact:true}).click();
    await page.getByLabel("Operación",{exact:true}).selectOption("conteo");
    assert.equal(await submit.textContent(),"Confirmar conteo");
    await page.getByLabel("Efectivo contado (COP)",{exact:true}).fill("190000");
    await submit.click();await page.getByText("Conteo confirmado",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Revisar conteo",exact:true}).click();
    assert.equal(await page.getByLabel("Operación",{exact:true}).inputValue(),"reverso");
    assert.equal(await submit.textContent(),"Revertir movimiento");
    await page.getByLabel("Concepto o justificación (sin datos de pacientes)",{exact:true}).fill("Reversión de prueba de interfaz");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await submit.click();await page.getByText("Caja abierta",{exact:true}).waitFor();
    assert.equal(f.ctx.getCuadre({fecha:today},f.tokens[actor]).totales.conteo,null);
    await page.getByRole("tab",{name:/Arriendos/}).click();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
    const file=path.join(os.tmpdir(),"psiq-caja-"+(device||"escritorio")+".png");await page.screenshot({path:file,fullPage:true});console.log("OK",actor,device||"escritorio",file);
    const before=calls.filter(a=>a==="getCuadre").length;
    await page.getByRole("tab",{name:/Movimientos/}).click();
    await page.getByText(/Valor reservado/).first().waitFor();
    await page.getByRole("tab",{name:"Registrar",exact:true}).click();
    await page.getByLabel("Operación",{exact:true}).selectOption("devolucion");
    assert.equal(await page.getByLabel("Valor reservado (COP)").count(),0);
    await page.getByRole("tab",{name:/Arriendos/}).click();
    await page.getByRole("tab",{name:/Arriendos/}).press("ArrowRight");
    assert.equal(await page.getByRole("tab",{name:"Registrar",exact:true}).getAttribute("aria-selected"),"true");
    await page.getByRole("tab",{name:"Registrar",exact:true}).press("Home");
    assert.equal(await page.getByRole("tab",{name:/Arriendos/}).getAttribute("aria-selected"),"true");
    assert.equal(calls.filter(a=>a==="getCuadre").length,before);
    await page.getByRole("button",{name:"Actividad",exact:true}).click();
    await page.getByText(/Caja del/).first().waitFor();
    const titles=await page.locator(".list-title").allTextContents();
    assert.ok(titles.every(t=>!t.includes("registró en caja de arriendos")));
    assert.ok(titles.some(t=>t.includes("Abono")));
    console.log("OK paneles sin consultas extra, campos contextuales, importe reservado y Actividad legible");
  }catch(err){
    const p=ctx.pages()[0];if(p)await p.screenshot({path:path.join(os.tmpdir(),'psiq-caja-error.png'),fullPage:true});throw err;
  }finally{await ctx.close();}
}
(async()=>{
  const browser=await pw.chromium.launch({executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
  try{for(const [device,actor] of (process.argv[2]==="compacto"?[["compacto","valentina"]]:[[null,"admin"],["iPhone 13","valentina"],["Pixel 5","valentina"],["compacto","valentina"],["Pixel 5","otro"],[null,"socio"],[null,"p1"]]))await run(browser,device,actor);}
  finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
