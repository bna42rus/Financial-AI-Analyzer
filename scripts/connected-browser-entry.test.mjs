import assert from 'node:assert/strict';
import {test} from 'node:test';
import {connectedBrowserModule,requireBrowserEntry} from './connected-browser-entry.mts';

const path='assets/index-q4Ux2K_F.js';
const tag=`<script type="module" crossorigin src="/${path}"></script>`;
const head=inner=>`<!doctype html>\n<html lang="ru"><head>${inner}</head><body><div id="root"></div></body></html>`;
const fakeBundle=(html,code='export {};')=>({'index.html':{type:'asset',source:html},
 [path]:{type:'chunk',fileName:path,code,isEntry:true,facadeModuleId:'/own/app/index.html'}});
const apply=(profile,bundle)=>requireBrowserEntry(profile).generateBundle.handler.call({error:code=>{throw Error(code);}},null,bundle);

test('both bundle guards require the actual Vite module, not merely a filename in HTML',()=>{
 const html=head(`<title>Приложение</title><meta name="description" content="a > b"/>\n ${tag}`);
 assert.equal(connectedBrowserModule(html),path);
 for(const prefix of ['WEB','CONTROL']){
  assert.doesNotThrow(()=>apply(prefix,fakeBundle(html)));
  for(const falseLink of [head(`<!-- ${tag} -->`),head(`<meta name='description' content='${tag}'>`),
    head(`<title>${tag}</title>`),head(`<link rel="modulepreload" href="/${path}">`),
    head(`<template>${tag}</template>`),head(tag+tag),head(tag.replace(' crossorigin','')),
    head(tag.replace('/assets/','/assets/../')),head(tag.replace('/assets/','https://outside.test/assets/'))]){
   assert.equal(connectedBrowserModule(falseLink),null);
   assert.throws(()=>apply(prefix,fakeBundle(falseLink)),new RegExp(prefix+'_BROWSER_ENTRY_NOT_EMITTED','u'));
  }
  assert.throws(()=>apply(prefix,fakeBundle(html.replace(path,'assets/another.js'))),new RegExp(prefix+'_BROWSER_ENTRY_NOT_EMITTED','u'));
  assert.throws(()=>apply(prefix,fakeBundle(html,'\n')),new RegExp(prefix+'_BROWSER_ENTRY_NOT_EMITTED','u'));
  const unrelated={type:'chunk',fileName:'assets/empty.js',code:' ',isEntry:false,facadeModuleId:null};
  assert.throws(()=>apply(prefix,{...fakeBundle(html),[unrelated.fileName]:unrelated}),new RegExp(prefix+'_JAVASCRIPT_CHUNK_EMPTY','u'));
 }
});
