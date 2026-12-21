/* Local file import boundary shared by native selection and file dropping. */
(function(root){
'use strict';
async function readFile(file){
 if(!file||!(/\.(txt|md)$/i).test(file.name||''))throw Error('Choose a .txt or .md file. For PDF or Word material, copy its text into the material box first.');
 if(file.size>102400)throw Error('The file is larger than 100 KB. Choose a smaller lesson extract or paste a shorter section.');
 let raw;
 try{raw=typeof file.text==='function'?await file.text():await new Promise((resolve,reject)=>{if(typeof root.FileReader!=='function'){reject(Error('File reading unavailable'));return;}const reader=new root.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.onabort=()=>reject(Error('File read cancelled'));reader.readAsText(file);});}
 catch(error){throw Error('Could not read this file. Try selecting it again, drop a .txt/.md file here, or paste its text below.');}
 if(typeof raw!=='string')throw Error('Could not read the file as plain text. Paste its text below.');
 const text=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 if(!text.trim())throw Error('This file is empty. Choose a file containing lesson text, or paste some material below.');
 if(text.includes('\0'))throw Error('This file does not look like plain text. Save it as UTF-8 .txt/.md or paste its text below.');
 if(text.length>20000)throw Error('The material exceeds 20,000 characters. Choose a shorter lesson extract or paste a smaller section.');
 return text;
}
function createImporter({applyText,onPending,onStatus}){
 let ticket=0,revision=0,pending=false;
 return {get pending(){return pending;},edited(){revision++;},async load(file){
 if(!file)return;
 const current=++ticket,atRevision=revision;pending=true;onPending(true);onStatus('Reading {file}…',false,{file:file.name});
 try{const text=await readFile(file);if(current!==ticket)return;if(atRevision!==revision){onStatus('Your edits were kept. The file did not replace the text you were editing.',false);return;}applyText(text);onStatus('Loaded {file}. Starting quest generation.',false,{file:file.name});return text;}
 catch(error){if(current===ticket&&atRevision===revision)onStatus(error.message,true);}
 finally{if(current===ticket){pending=false;onPending(false);}}
 }};
}
const api={readFile,createImporter};root.BQUpload=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
