#!/usr/bin/env node
// Offline HTML -> one lossless full-slide picture per PowerPoint page.
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright';
import pptxgen from 'pptxgenjs';
import JSZip from 'jszip';

const usage = 'node scripts/export-deck.mjs index.html [out.pptx | --check] [--width 1920] [--channel chrome] [--force]';
async function run(){
  const {values:args,positionals:pos}=parseArgs({allowPositionals:true,options:{
    channel:{type:'string'},width:{type:'string',default:'1920'},check:{type:'boolean'},
    help:{type:'boolean'},force:{type:'boolean'}
  }});
  if(args.help) return console.log(usage);
  if(pos.length!==(args.check?1:2)) throw Error(usage);
  const input=path.resolve(pos[0]), out=args.check?null:path.resolve(pos[1]);
  const width=Number(args.width), height=width*9/16;
  if(![1280,1920,2560,3840].includes(width)) throw Error('--width 支持 1280、1920、2560 或 3840');
  if(!/\.html?$/i.test(input) || (out && !/\.pptx$/i.test(out))) throw Error(usage);
  await fs.access(input);
  if(out && !args.force && await fs.stat(out).catch(()=>null)) throw Error('目标已存在，请换文件名或明确使用 --force');
  const browser=await chromium.launch({channel:args.channel,headless:true});
  const files=[],errors=new Set();
  try{
    const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:width/1280,
      reducedMotion:'reduce',offline:true,serviceWorkers:'block'});
    const page=await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',e=>errors.add(e.message));
    // Chrome can stop a successful local media read after buffering the needed frames.
    const bufferedMedia=new WeakSet();
    page.on('response',res=>{
      if(res.ok() && res.url().startsWith('file:') && res.request().resourceType()==='media')
        bufferedMedia.add(res.request());
    });
    page.on('requestfailed',r=>{
      if(bufferedMedia.has(r) && r.failure()?.errorText==='net::ERR_ABORTED')return;
      errors.add('资源加载失败 '+r.url().slice(0,180));
    });
    await ctx.route(/^https?:/i,r=>{errors.add('离线依赖 '+r.request().url().slice(0,180));return r.abort();});
    await page.goto(pathToFileURL(input).href,{waitUntil:'load'});
    await page.addStyleTag({content:'[data-screen-only]{display:none!important} *,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'});
    const plan=await page.evaluate(()=>{
      const stages=document.querySelectorAll('.stage[data-print-deck]');
      if(stages.length!==1) throw Error('需要一个 .stage[data-print-deck]。请从随附模板创建或适配旧稿。');
      const all=[...stages[0].querySelectorAll(':scope > section.slide')];
      if(!all.length || !window.campusDeck || campusDeck.count!==all.length) throw Error('请核对 section.slide 和 assets/deck.js');
      return all.flatMap((el,i)=>el.hasAttribute('data-print-slide')?[i]:[]);
    });
    if(!plan.length) throw Error('未选中任何 data-print-slide，已停止导出');
    const pptx=new pptxgen();
    pptx.layout='LAYOUT_WIDE';
    pptx.author='campus-ppt';pptx.company='';pptx.title='';pptx.subject='';
    for(const i of plan){
      const issue=await page.evaluate(async index=>{
        campusDeck.go(index);
        const stage=document.querySelector('.stage');
        const el=stage.querySelectorAll(':scope > section.slide')[index];
        if(el.hidden || stage.querySelectorAll(':scope > .slide:not([hidden])').length!==1) return '当前页没有单独显示';
        const visible=x=>x.getClientRects().length!==0 && getComputedStyle(x).visibility!=='hidden';
        const ready=async()=>{
          const waits=[];
          for(const img of el.querySelectorAll('img')) if(visible(img)){
            img.loading='eager'; waits.push(img.decode().catch(()=>{throw Error('图片不可用 '+img.getAttribute('src')?.slice(0,100));}));
          }
          for(const v of el.querySelectorAll('video')) if(visible(v)){
            if(v.error) return '视频加载或解码失败 '+v.currentSrc.slice(0,100);
            if(!v.poster) return '视频需要本地 poster 封面，或为导出另设静态页';
            const img=new Image(); img.src=v.poster; await img.decode();
            img.style.cssText='height:100%;width:100%;object-fit:contain;min-height:0';
            v.replaceWith(img);
          }
          for(const x of [el,...el.querySelectorAll('*')]) if(visible(x)){
            for(const m of getComputedStyle(x).backgroundImage.matchAll(/url\("([^"]+)"\)/g)){
              const img=new Image();img.src=m[1];waits.push(img.decode());
            }
          }
          await Promise.all(waits);
          await document.fonts.ready;
          if([...document.fonts].some(f=>f.status==='error')) return '字体加载失败';
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const box=stage.getBoundingClientRect();
          if(Math.abs(box.width-1280)>.5||Math.abs(box.height-720)>.5||Math.abs(box.x)>.5||Math.abs(box.y)>.5) return '放映舞台应在 1280 × 720 窗口中铺满画面';
          if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)return '页面溢出';
          const bands=[...el.children].filter(visible).filter(x=>getComputedStyle(x).position!=='absolute');
          for(let k=1;k<bands.length;k++){
            const a=bands[k-1].getBoundingClientRect(), b=bands[k].getBoundingClientRect();
            if(a.bottom>b.top+1 && a.right>b.left+1 && b.right>a.left+1) return '标题、主体或页脚发生重叠';
          }
          if(!el.innerText.trim() && ![...el.querySelectorAll('img,svg,canvas')].some(visible)) return '页面没有可见内容';
          for(const x of el.querySelectorAll('h1,h2,h3,p,li,img,figcaption,footer,[data-check]')){
            if(!visible(x))continue;
            const b=x.getBoundingClientRect();
            if(b.left<box.left-1||b.right>box.right+1||b.top<box.top-1||b.bottom>box.bottom+1||
              (getComputedStyle(x).overflowY!=="visible" && x.scrollHeight>x.clientHeight+2 && x.clientHeight>0) || (x.scrollWidth>x.clientWidth+2 && x.clientWidth>0))
              return '内容超出边界 '+(x.alt||x.innerText||x.tagName).slice(0,48);
          }
        };
        return Promise.race([ready(),new Promise(resolve=>setTimeout(()=>resolve('等待素材超时'),10000))]);
      },i).catch(e=>e.message);
      if(issue) errors.add('第 '+(i+1)+' 页 '+issue);
      if(errors.size) throw Error([...errors].join('\n'));
      if(args.check) continue;
      const png=await page.screenshot({type:'png',animations:'disabled',scale:'device'});
      if(png.readUInt32BE(16)!==width||png.readUInt32BE(20)!==height)throw Error('截图尺寸异常');
      const slide=pptx.addSlide();
      slide.addImage({data:'data:image/png;base64,'+png.toString('base64'),x:0,y:0,w:13.333333333333334,h:7.5});
      files.push(png);
    }
    if(errors.size)throw Error([...errors].join('\n'));
    console.log('已核对 '+plan.length+' 页，源页码 '+plan.map(i=>i+1).join(', '));
    if(args.check) return;
    const bytes=await pptx.write({outputType:'nodebuffer',compression:true});
    const zip=await JSZip.loadAsync(bytes,{checkCRC32:true});
    // PptxGenJS 4.0.1 can declare one master per slide while emitting just one.
    // Drop only redundant MIME overrides for absent master parts.
    const manifest='[Content_Types].xml';
    const raw=await zip.file(manifest).async('string');
    const clean=raw.replace(/<Override\b[^>]*PartName="\/(ppt\/slideMasters\/slideMaster\d+\.xml)"[^>]*\/>/g,
      (tag,part)=>zip.file(part)?tag:'');
    if(raw!==clean) zip.file(manifest,clean);
    const slides=zip.file(/^ppt\/slides\/slide\d+\.xml$/);
    if(slides.length!==files.length) throw Error('页数与源稿不符');
    for(let i=0;i<slides.length;i++){
      const name='slide'+(i+1)+'.xml';
      const xml=await zip.file('ppt/slides/'+name).async('string');
      const rels=await zip.file('ppt/slides/_rels/'+name+'.rels').async('string');
      const target=rels.match(/Target="\.\.\/(media\/[^"]+\.png)"/i)?.[1];
      if(!target || (xml.match(/<p:pic>/g)||[]).length!==1 || /<p:sp>|<a:t>/.test(xml)
        || !(await zip.file('ppt/'+target).async('nodebuffer')).equals(files[i]))
        throw Error('第 '+(i+1)+' 页图片或结构核对失败');
    }
    await fs.mkdir(path.dirname(out),{recursive:true});
    const temp=await fs.mkdtemp(path.join(path.dirname(out),'.campus-'));
    try{
      const file=path.join(temp,'verified.pptx');
      await fs.writeFile(file,raw===clean ? bytes : await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:1}}));
      if(args.force) await fs.rename(file,out);
      else await fs.copyFile(file,out,constants.COPYFILE_EXCL);
    } finally{await fs.rm(temp,{recursive:true,force:true});}
    console.log(out+' · '+width+' × '+height+' · 每页一张 PNG，文字和图表不可单独编辑');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error('campus-ppt: '+e.message);process.exitCode=1;});
