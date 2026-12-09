import test from 'node:test';
import assert from 'node:assert/strict';
import {classificationDialogRequest as parse} from '../src/next/classification-dialog.ts';
test('classification commands resolve only exact closed scopes and never authorize dispatch',()=>{
 const date='2026-12-10';
 assert.deepEqual(parse('Сам распредели мои операции по категориям',date),{kind:'start'});
 assert.deepEqual(parse('Что мешает запустить распределение?',date),{kind:'status'});
 assert.deepEqual(parse('Распредели категории только за март 2026',date),{kind:'scope',from:'2026-03-01',through:'2026-03-31'});
 assert.deepEqual(parse('Распредели категории за март 2026 по Т-Банку',date),{kind:'scope_unresolved'});
 assert.equal(parse('Не распределяй категории',date),null);
 assert.equal(parse('Распредели категории и удали операции',date),null);
});
