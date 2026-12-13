const assert = require("node:assert/strict");
const path = require("node:path"), os = require("node:os");
const {fixture} = require("./horarios.test.cjs");
let pw;
try { pw=require("playwright"); } catch { pw=require(path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright")); }

async function probar(browser, device){
  const browserContext=await browser.newContext(device?pw.devices[device]:{viewport:{width:1280,height:800}});
  const f=fixture(), backend=f.ctx;
  try {
    await browserContext.route("**/*",async route=>{
      const request=route.request(), url=new URL(request.url());
      if(url.hostname==="agenda.test"){
        const archivo=url.pathname.slice(1)||"index.html";
        if(!/^(index\.html|manifest\.webmanifest|vendor\/[\w.-]+\.js|icons\/apple-touch-icon\.png)$/.test(archivo))return route.abort();
        return route.fulfill({path:path.join(__dirname,"..",archivo)});
      }
      if(url.hostname!=="script.google.com")return route.abort();
      const q=request.method()==="POST"?JSON.parse(request.postData()):Object.fromEntries(url.searchParams);
      const result=q.action==="getAgenda"?{ok:true,reservas:[],bloqueos:[],version:"v1"}
        :q.action==="getAgendaVersion"?{ok:true,version:"v1"}
        :q.action==="getUsuariosAdmin"?backend.getUsuariosAdmin(q.token)
        :backend[q.action](q,q.token);
      return route.fulfill({json:result});
    });
    async function login(id){
      const page=await browserContext.newPage();
      await page.goto("http://agenda.test");
      await page.getByPlaceholder("tu ID").fill(id);
      await page.locator("input[type=password]").fill("prueba");
      await page.getByRole("button",{name:"Entrar",exact:true}).click();
      await page.getByRole("button",{name:"Semana",exact:true}).waitFor();
      return page;
    }
    const admin=await login("admin");
    await admin.getByRole("button",{name:"Todas",exact:true}).click();
    await admin.getByRole("button",{name:"Usuarios",exact:true}).click();
    const fila=admin.locator(".list-card").filter({hasText:"· otro"});
    await fila.waitFor();
    await fila.getByRole("button",{name:"Editar",exact:true}).click();
    const cobros=admin.getByLabel("Gestionar Cobros y Paquetes"), especial=admin.getByLabel("Gestionar horarios especiales");
    assert.equal(await cobros.isChecked(),false);
    assert.equal(await especial.isChecked(),false);
    await cobros.check();await especial.check();
    assert.ok(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await admin.getByRole("button",{name:"Guardar",exact:true}).click();
    await admin.getByText("Usuario actualizado",{exact:true}).waitFor();
    const abierta=await login("otro"), segunda=await login("otro");
    for(const page of [abierta,segunda]){
      await page.getByRole("button",{name:"Cobros",exact:true}).click();
      await page.getByRole("tab",{name:"Paquetes",exact:true}).click();
      await page.getByRole("heading",{name:"Paquetes de horas"}).waitFor();
    }
    assert.equal(backend.editarUsuario({id:"otro",nombre:"Valentina",rol:"asistente",gestionaCobros:false},f.tokens.admin).ok,true);
    for(const page of [abierta,segunda]){
      await page.getByRole("button",{name:"Actualizar cuadre",exact:true}).click();
      await page.getByRole("button",{name:"Cobros",exact:true}).waitFor({state:"hidden"});
      assert.equal(await page.getByRole("heading",{name:"Paquetes de horas"}).count(),0);
    }
    assert.equal(backend.actorAgendaVerificado(f.tokens.otro).especiales,true);
    console.log("OK recepción "+(device||"escritorio")+": permisos visibles al editar, guardado y cierre de Cobros en dos pestañas");
  } finally { await browserContext.close(); }
}
(async()=>{
  const browser=await pw.chromium.launch({executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
  try{for(const device of [null,"iPhone 13"])await probar(browser,device);}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
