import http from 'node:http';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const [book,jquery,chrome,profile]=process.argv.slice(2);
if(!profile||fs.existsSync(profile))throw Error('Expected BaiBai Book dist folder, jQuery file, Chrome executable and a new temporary profile path');
const html=`<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="connect-src 'self'; img-src 'self' data:; script-src 'self' 'unsafe-inline' 'unsafe-eval'"><script src="/jquery.js"></script></head><body>
<textarea id="send_textarea"></textarea><div id="extensions_settings"></div><div id="chat"></div>
<button class="character_select" chid="1">B</button><button class="select_chat_block" file_name="second.jsonl">second</button>
<pre id="result">loading</pre><script type="module" src="/test.js"></script></body></html>`;
const core=`
const listeners={};
export const event_types=new Proxy({}, {get:(_,name)=>name});
export const eventSource={
 on(name,fn){(listeners[name]??=[]).push(fn);if(name==='APP_READY'&&window.ready)fn()},
 removeListener(name,fn){listeners[name]=listeners[name]?.filter(f=>f!==fn)},
 emit(name,...args){for(const f of [...listeners[name]||[]])f(...args)}
};
export function saveSettingsDebounced(){}
export const is_send_press=false,isChatSaving=false;
`;
const test=`
import {eventSource,event_types} from '/script.js';
import {extension_settings} from '/scripts/extensions.js';
const child=!!window.__PT_CHILD_ID__, result=document.querySelector('#result');
const report=x=>{result.textContent=x;fetch('/result',{method:'POST',body:x})};
const log=(...a)=>fetch('/log',{method:'POST',body:a.join(' ').slice(0,300)});
const old=console.error;console.error=(...a)=>{log(...a);old(...a)};
window.onerror=(m,u,l,c,e)=>log(m,e?.stack);
window.onunhandledrejection=e=>log(e.reason?.stack||e.reason);
const c=window.mock={eventSource,eventTypes:event_types,characters:[{avatar:'a.png',name:'Alpha',chat:'first'},{avatar:'b.png',name:'Beta',chat:'first'}],
 getRequestHeaders:()=>({'Content-Type':'application/json'}),extensionSettings:extension_settings,
 chat:[],chatMetadata:{},getCurrentChatId:()=>c.chatId,name1:'User',name2:'Alpha',setExtensionPrompt(){},saveSettingsDebounced(){},saveMetadataDebounced(){},
 generateRaw:()=>new Promise(resolve=>{window.finishSummary=x=>resolve(JSON.stringify({summary:x}))}),
 saveChat:async()=>{
    if(!c.chatId)return;
    const response=await fetch('/api/chats/save',{method:'POST',headers:c.getRequestHeaders(),
       body:JSON.stringify({avatar_url:c.characters[c.characterId].avatar,file_name:c.chatId,chat:c.chat})})
       .catch(error=>{
         if(!window.__PT_CHAT_WRITE_READY__ && child && !c.chat[0]?.extra?.bbs_leaf && error.message.includes('历史聊天尚未验证'))return null;
         throw error;
       });
    if(!response)return;
    window.saved=await response.json();
 },
 selectCharacterById(id,{chatFile}={}){c.characterId=id;c.name2=c.characters[id].name;c.openCharacterChat(chatFile||'first')},
 openCharacterChat(id){c.chatId=id;c.chatMetadata={};c.chat.splice(0,c.chat.length,{name:c.name2,is_user:false,mes:'Story '+id+' '+c.name2,extra:{}},{is_user:true,mes:'Continue'});eventSource.emit('CHAT_CHANGED',id)}
};
window.SillyTavern={getContext:()=>c};
const wait=async(fn,name)=>{for(let i=0;i<200;i++){if(fn())return;await new Promise(r=>setTimeout(r,50))}throw Error(name+' '+document.body.innerText.slice(-400))};
const verify=(ok,m)=>{if(!ok)throw Error(m)};
try{
 if(!child)c.selectCharacterById(0);
 await import('/scripts/extensions/third-party/parallel-chat/index.js');
 await import('/book/index.js');
 window.ready=true;eventSource.emit('APP_READY');
 if(!child){
 await wait(()=>window.__PARALLEL_TAVERN_V2__?.diagnostics?.().enabled,'parallel');
 const pt=window.__PARALLEL_TAVERN_V2__,active=()=>pt.getActiveWindow();
 await wait(()=>window.STBaiBaiBook,'main book');
 eventSource.emit('USER_MESSAGE_RENDERED',1);
 await wait(()=>window.finishSummary,'A request');
 document.querySelector('.character_select').click();
 await wait(()=>active()!==window,'B activation');
 const b=active();await wait(()=>b.STBaiBaiBook,'B book');
 b.mock.eventSource.emit('USER_MESSAGE_RENDERED',1);
 await wait(()=>b.finishSummary,'B request');
 b.document.querySelector('.select_chat_block').click();
 await wait(()=>active()!==window&&active()!==b,'second history');
 const d=active();await wait(()=>d.STBaiBaiBook,'second book');
 d.mock.eventSource.emit('USER_MESSAGE_RENDERED',1);
 await wait(()=>d.finishSummary,'C request');
 verify(new Set([window.STBaiBaiBook,b.STBaiBaiBook,d.STBaiBaiBook]).size===3,'shared book');
 const navigate=(w,filename)=>{const button=w.document.querySelector('.select_chat_block');button.setAttribute('file_name',filename+'.jsonl');button.click()};
 navigate(d,'first');
 verify(active()===b,'B did not activate immediately during three summaries');
 navigate(b,'second');
 verify(active()===d,'second history did not activate while summaries running');
 d.finishSummary('C only');
 await wait(()=>d.mock.chat[0].extra.bbs_leaf,'C leaf');
 b.finishSummary('B only');
 await wait(()=>b.mock.chat[0].extra.bbs_leaf,'B leaf');
 window.finishSummary('A only');
 const expected=[['a.png','first','A only'],['b.png','first','B only'],['b.png','second','C only']];
 await wait(()=>[window,b,d].every(w=>w.saved?.[2]),'saves');
 const actual=[window,b,d].map(w=>w.saved);
 verify(JSON.stringify(expected)===JSON.stringify(actual),JSON.stringify(actual));
 verify(active()===d,'focus stolen');
 navigate(d,'first');
 verify(active()===b,'existing chat did not switch synchronously');
 report('PASS '+JSON.stringify(actual));
 }
}catch(e){report('FAIL '+e.stack)}
`;
let ok=false;
const server=http.createServer((req,res)=>{
 const url=req.url.split('?')[0];
 if(url==='/api/chats/save'){
   let s='';req.on('data',d=>s+=d);req.on('end',()=>{
     const {avatar_url,file_name,chat}=JSON.parse(s),summary=chat[0]?.extra?.bbs_leaf?.text;
     const row=[avatar_url,file_name,summary];
     if(summary)console.log('save',row);
     res.setHeader('Content-Type','application/json');res.end(JSON.stringify(row));
   });return;
 }
 if(url==='/log'||url==='/result'){let s='';req.on('data',d=>s+=d);req.on('end',()=>{console.log(url,s);if(url==='/result')ok=s.startsWith('PASS');res.end('ok')});return}
 const files={'/':html,'/test.js':test,'/script.js':core,'/scripts/extensions.js':'export const extension_settings={parallel_tavern:{parallelEnabled:true,runtimeMode:"low-memory",profileSchema:2,rememberCharacterSettings:false}}','/scripts/openai.js':'export const oai_settings={}', '/api/characters/chats':JSON.stringify([{file_name:'first.jsonl',chat_items:2},{file_name:'second.jsonl',chat_items:2}])};
 let body=files[url];
 if(url==='/jquery.js')body=fs.readFileSync(jquery);
 if(/^\/book\/index\.(js|css)$/.test(url))body=fs.readFileSync(path.join(book,path.basename(url)));
 if(/^\/scripts\/extensions\/third-party\/parallel-chat\/[\w-]+\.js$/.test(url))body=fs.readFileSync(path.join(root,path.basename(url)));
 if(!body){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',url==='/'?'text/html; charset=utf-8':url.endsWith('.css')?'text/css':url.endsWith('.js')?'text/javascript':'application/json');res.end(body);
});
server.listen(0,'127.0.0.1',()=>{
 const p=spawn(chrome,['--headless=new','--disable-background-networking','--disable-gpu','--no-first-run','--no-default-browser-check','--user-data-dir='+path.resolve(profile),'--virtual-time-budget=35000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
 p.on('close',()=>{if(!ok)console.log(out.match(/<pre id="result">[^<]*/)?.[0],err.slice(-350));server.close();process.exitCode=ok?0:1});
});
