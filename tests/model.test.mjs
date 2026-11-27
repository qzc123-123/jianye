import test from 'node:test';
import assert from 'node:assert/strict';
import {paragraphParts,paragraphBoundaries,textOf,deleteText,insertText,toggleEdit,cleanText,cleanIndexToOffset,makeAnchor,resolveAnchor,initialDocument,searchBook,restoreText} from '../src/model.ts';
import {validateDocument} from '../src/documentValidation.ts';

const makeBook=(text)=>({chapters:[{id:'c',title:'测试',blocks:[{id:'b',type:'p',runs:[{source:'b',start:0,text,kind:'original',deletedBy:[]}]}]}]});
test('a partial restore clears overlapping deletion marks only inside the selected range',()=>{
 const book=makeBook('甲乙丙丁戊己庚辛');deleteText(book,[{blockId:'b',start:1,end:6}],'a');deleteText(book,[{blockId:'b',start:2,end:5}],'b');
 const restored=restoreText(book,[{blockId:'b',start:3,end:5}]);const edit={id:'r',type:'restore',restored,active:true};assert.equal(cleanText(book.chapters[0].blocks[0]),'甲丁戊庚辛');toggleEdit(book,edit,false);assert.equal(cleanText(book.chapters[0].blocks[0]),'甲庚辛');toggleEdit(book,edit,true);assert.equal(cleanText(book.chapters[0].blocks[0]),'甲丁戊庚辛');
});

test('reading copies reject damaged data before it can replace a saved book',()=>{
  const book={...makeBook('原文'),id:'test',title:'书籍',author:'作者',resources:{}};
  const doc=initialDocument(book);assert.equal(validateDocument(doc),doc);
  for(const damage of [d=>delete d.reading,d=>d.book.chapters[0].blocks[0].runs[0].deletedBy=null,d=>d.reading.chapter=999,d=>d.settings.paper='invalid',d=>d.drawing.elements=[{id:'bad',type:'text'}],d=>d.drawing.appState.zoom={value:0}]){
    const bad=structuredClone(doc);damage(bad);assert.throws(()=>validateDocument(bad),/不完整/);
  }
});
test('search finds repeated occurrences and reports truncation with stable edited offsets',()=>{
  const book=makeBook('旧前文。目标和另一个目标。目标');deleteText(book,[{blockId:'b',start:0,end:4}],'delete');
  const all=searchBook(book,'目标');assert.equal(all.more,false);assert.deepEqual(all.results.map(r=>r.offset),[4,10,13]);
  const limited=searchBook(book,'目标',2);assert.equal(limited.more,true);assert.equal(limited.results.length,2);
  assert.deepEqual(searchBook(book,'  ').results,[]);
});

test('automatic paragraphs preserve every character and keep stable source offsets',()=>{
  const text=('人可以从确定的知识出发，逐渐检查这些知识所依赖的条件。').repeat(15)+'当条件发生变化，我们也要重新检查自己的判断。';
  const block=makeBook(text).chapters[0].blocks[0];const parts=paragraphParts(block);
  assert.ok(parts.length>2);assert.equal(parts.flatMap(p=>p.runs).map(r=>r.text).join(''),text);
  for(const part of parts){assert.equal(part.runs.map(r=>r.text).join(''),text.slice(part.start,part.end));assert.equal(part.runs[0].start,part.start);}
  assert.equal(paragraphParts(block,false).length,1);
});
test('explicit paragraph breaks and inline image markers are retained',()=>{
  const text='第一段包含公式\ufffc。\n\n第二段不应消失。';const block=makeBook(text).chapters[0].blocks[0];
  assert.equal(paragraphParts(block).length,2);assert.equal(paragraphParts(block).flatMap(p=>p.runs).map(r=>r.text).join(''),text);
});
test('restoring one deletion preserves later insertions and other deletion marks',()=>{
  const book=makeBook('甲乙丙丁戊己庚辛');
  deleteText(book,[{blockId:'b',start:1,end:4}],'delete-a');
  insertText(book,'b',5,'自己的想法','idea');
  deleteText(book,[{blockId:'b',start:2,end:4}],'delete-b');
  const a={id:'delete-a',type:'delete',active:true};toggleEdit(book,a,false);
  assert.equal(textOf(book.chapters[0].blocks[0]),'甲乙丙丁戊自己的想法己庚辛');
  assert.equal(cleanText(book.chapters[0].blocks[0]),'甲乙戊自己的想法己庚辛');
  toggleEdit(book,a,true);assert.equal(cleanText(book.chapters[0].blocks[0]),'甲戊自己的想法己庚辛');
});
test('undoing a thought leaves the source and later independent edits intact',()=>{
  const book=makeBook('原文保持完整。');insertText(book,'b',2,'想法甲','idea-a');insertText(book,'b',5,'想法乙','idea-b');
  toggleEdit(book,{id:'idea-a',type:'insert',active:true},false);
  assert.equal(textOf(book.chapters[0].blocks[0]),'原文想法乙保持完整。');
});
test('a long quotation is not split inside quotation marks',()=>{
  const text='作者说：“'+('这是引文中的同一个观点。').repeat(18)+'”接着，读者可以回到自己的问题。';
  const breaks=paragraphBoundaries(text);assert.deepEqual(breaks,[0,text.length]);
});
test('search positions remain correct after a deleted prefix and inline image',()=>{
  const block={id:'b',type:'p',runs:[{source:'b',start:0,text:'删掉的旧前文',kind:'original',deletedBy:['d']},{source:'b',start:6,text:'\ufffc',kind:'image',deletedBy:[]},{source:'b',start:7,text:'保留的结论',kind:'original',deletedBy:[]}]};
  assert.equal(cleanText(block),'保留的结论');assert.equal(cleanIndexToOffset(block,3),10);
});
test('very long sentences can expand at clause pauses without changing text',()=>{
  const text=('这是一段需要保留逻辑关系但包含许多分句的文字，').repeat(20)+'最后才到达句子的结尾。';
  const block=makeBook(text).chapters[0].blocks[0];const parts=paragraphParts(block);
  assert.ok(parts.length>2);assert.equal(parts.flatMap(p=>p.runs).map(r=>r.text).join(''),text);
  assert.ok(parts.slice(0,-1).every(p=>p.runs.map(r=>r.text).join('').endsWith('，')));
});
test('an excerpt still points to its original word after insertions before it',()=>{
  const book=makeBook('前文之后是需要记住的原句。');const anchor=makeAnchor(book,0,'b',5);
  insertText(book,'b',2,'我后来写下的一段想法。','later');
  const moved=resolveAnchor(book,anchor);assert.equal(textOf(book.chapters[0].blocks[0]).slice(moved.offset),'需要记住的原句。');
  toggleEdit(book,{id:'later',type:'insert',active:true},false);assert.equal(resolveAnchor(book,anchor).offset,5);
});
test('deleting inserted text removes its space and can restore it independently',()=>{
  const book=makeBook('甲乙丙丁');insertText(book,'b',2,'自己的想法','idea');
  const source=makeAnchor(book,0,'b',7);deleteText(book,[{blockId:'b',start:3,end:5}],'del');
  const block=book.chapters[0].blocks[0];assert.equal(textOf(block),'甲乙自想法丙丁');assert.equal(resolveAnchor(book,source).offset,5);
  insertText(book,'b',3,'新','later');assert.equal(textOf(block),'甲乙自新想法丙丁');
  const edit={id:'del',type:'delete',active:true};toggleEdit(book,edit,false);assert.equal(textOf(block),'甲乙自己的新想法丙丁');
  toggleEdit(book,edit,true);assert.equal(textOf(block),'甲乙自新想法丙丁');
});
test('a mixed deletion keeps faded original and removes inserted text',()=>{
  const book=makeBook('甲乙丙丁');insertText(book,'b',2,'想法','idea');deleteText(book,[{blockId:'b',start:1,end:5}],'mixed');
  const block=book.chapters[0].blocks[0];assert.equal(textOf(block),'甲乙丙丁');assert.equal(cleanText(block),'甲丁');
  toggleEdit(book,{id:'mixed',type:'delete',active:true},false);assert.equal(textOf(block),'甲乙想法丙丁');
});
