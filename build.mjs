import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
const read = f=>readFileSync('src/'+f,'utf8')
mkdirSync('dist',{recursive:true})
const tabs=read('tabs.html')
const lab=read('main.js').replace('FIELD_BASE64',readFileSync('physics/field.bin').toString('base64')).replace('/*WGSL*/',()=>read('lab.wgsl'))
writeFileSync('dist/lab.html',read('page.html').replace('<header>',tabs+'<header>').replace('/*LAB*/',()=>lab))
const {outputFiles}=await build({entryPoints:['drive/main.js'],loader:{'.bin':'binary'},bundle:true,format:'iife',minify:true,write:false,legalComments:'inline'})
const html=readFileSync('drive/index.html','utf8').replace('<div id="hud">',tabs.replace('id="driveTab"','aria-current="true" id="driveTab"')+'<div id="hud">')
const license=readFileSync('node_modules/three/LICENSE','utf8')
writeFileSync('dist/index.html',html.replace('<script src="./bundle.js"></script>',()=>'<script>/*'+license+'*/\n'+outputFiles[0].text+'</script>'))
