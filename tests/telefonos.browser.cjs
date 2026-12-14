const assert=require("node:assert/strict");
const path=require("node:path"),os=require("node:os");
const {fixture}=require("./horarios.test.cjs");
let pw;try{pw=require("playwright");}catch{pw=require(path.join(os.homedir(),".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright"));}

async function run(browser){
  const f=fixture(),errors=[];
  const grant=v=>f.ctx.editarUsuario({id:"otro",nombre:"Recepción de prueba",rol:"asistente",consultaTelefonos:v},f.tokens.admin);
  assert.equal(grant(true).ok,true);
  async function login(id,device){
    const context=await browser.newContext({...pw.devices[device],permissions:["clipboard-read","clipboard-write"]});
    await context.route("**/*",async route=>{
      const request=route.request(),url=new URL(request.url());
      if(url.hostname==="localhost"){
        const file=url.pathname.slice(1)||"index.html";
        if(!/^(index\.html|manifest\.webmanifest|vendor\/[\w.-]+\.js|icons\/apple-touch-icon\.png)$/.test(file))return route.abort();
        return route.fulfill({path:path.join(__dirname,"..",file)});
      }
      if(url.hostname!=="script.google.com")return route.abort();
      const e=request.method()==="POST"?{postData:{contents:request.postData()}}:{parameter:Object.fromEntries(url.searchParams)};
      const action=e.parameter?.action||JSON.parse(e.postData?.contents||"{}").action;
      const json=action==="getAgenda"?{ok:true,reservas:[],bloqueos:[],version:"v1"}
        :action==="getAgendaVersion"?{ok:true,version:"v1"}:JSON.parse(f.ctx.handle(e).text);
      return route.fulfill({json});
    });
    const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));
    await page.goto("http://localhost");await page.getByPlaceholder("tu ID").fill(id);
    await page.locator('input[type="password"]').fill("prueba");
    await page.getByRole("button",{name:"Entrar",exact:true}).click();
    await page.getByRole("button",{name:"Semana",exact:true}).waitFor();
    return page;
  }
  const mobile=await login("p1","iPhone 13");
  await mobile.getByLabel("Menú de cuenta").click();
  await mobile.getByRole("button",{name:"Mi perfil",exact:true}).click();
  const campo=mobile.getByLabel("Teléfono (opcional)");
  const guardar=mobile.getByRole("button",{name:"Guardar teléfono"});
  const guardarNumero=async(v,esperado)=>{
    await campo.fill(v);await guardar.click();
    await mobile.getByText("Teléfono guardado.",{exact:true}).waitFor();
    assert.equal(await campo.inputValue(),esperado);
  };
  await guardarNumero("+57 3001234567","+573001234567");
  await guardarNumero("+44 2012345678","+442012345678");
  const escritorio=await login("otro","Desktop Chrome");
  await escritorio.getByRole("button",{name:"Todas",exact:true}).click();
  const abrir=escritorio.getByRole("button",{name:"Consultar teléfono"});
  async function ficha(){
    await abrir.click();
    await escritorio.getByLabel("Buscar profesional").fill("Profesional 1");
    await escritorio.getByRole("dialog").getByLabel("Profesional",{exact:true}).selectOption("p1");
    await escritorio.getByRole("button",{name:"Ver ficha"}).click();
  }
  await ficha();
  await escritorio.getByText("+442012345678",{exact:true}).waitFor();
  const copiar=escritorio.getByRole("button",{name:"Copiar número"});
  await escritorio.bringToFront();
  await copiar.click();
  await escritorio.getByText(/Número copiado\.|No se pudo/).waitFor({timeout:10000});
  assert.equal(await escritorio.getByRole("dialog").getByRole("status").last().textContent(),"Número copiado.");
  assert.equal(await escritorio.evaluate(()=>navigator.clipboard.readText()),"+442012345678");
  const editar=escritorio.getByRole("button",{name:"Editar teléfono",exact:true});
  assert.equal(await editar.count(),0);
  const permisoEditar=editaTelefonos=>f.ctx.editarUsuario({id:"otro",nombre:"Recepción de prueba",rol:"asistente",editaTelefonos},f.tokens.admin);
  assert.equal(permisoEditar(true).ok,true);
  await escritorio.getByRole("button",{name:"Ver ficha"}).click();
  await editar.click();
  const campoDelegado=escritorio.getByLabel("Teléfono (opcional)");
  const guardarDelegado=escritorio.getByRole("button",{name:"Guardar teléfono"});
  await campoDelegado.fill("3001234567");await guardarDelegado.click();
  await escritorio.getByText("Teléfono guardado.",{exact:true}).waitFor();
  await editar.click();await campoDelegado.fill("3007654321");
  assert.equal(permisoEditar(false).ok,true);
  await guardarDelegado.click();
  await escritorio.getByText("No tienes permiso para editar teléfonos.",{exact:true}).waitFor();
  assert.equal(await editar.count(),0);
  await escritorio.getByRole("button",{name:"Ver ficha"}).click();
  await escritorio.getByText("3001234567",{exact:true}).waitFor();
  await guardarNumero("","");
  await escritorio.getByRole("button",{name:"Ver ficha"}).click();
  await escritorio.getByText("Sin teléfono registrado",{exact:true}).waitFor();
  await guardarNumero("3001234567","3001234567");
  await escritorio.getByRole("button",{name:"Ver ficha"}).click();
  await escritorio.getByText("3001234567",{exact:true}).waitFor();
  assert.equal(grant(false).ok,true);
  await escritorio.bringToFront();await copiar.click();
  await abrir.waitFor({state:"hidden"});
  assert.equal(await escritorio.getByText("3001234567",{exact:true}).count(),0);
  assert.equal(await escritorio.evaluate(()=>navigator.clipboard.readText()),"+442012345678");
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log("OK teléfonos: perfil en iPhone emulado; búsqueda, edición, copia y revocaciones independientes en escritorio");
}
(async()=>{
  const browser=await pw.chromium.launch({executablePath:process.env.CHROME_PATH||"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
  try{await run(browser);}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
