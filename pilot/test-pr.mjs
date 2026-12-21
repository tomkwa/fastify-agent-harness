// Real files and Git objects. Test double for gh. No network transports allowed.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const temp = mkdtempSync(join(tmpdir(), 'dune-publish-'));
try {
  const branch = 'feature/price-preview';
  const env = {
    PATH: process.env.PATH, HOME: temp, GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file', FIXTURE: join(temp, 'pr.json'),
  };
  const git = (...args) => execFileSync('git', args, {cwd:temp,env,encoding:'utf8'}).trim();
  git('clone','-q','-b',branch,join(import.meta.dirname,'price-preview.bundle'),'work');
  const repo = (...args) => git('-C','work',...args);
  const base = repo('rev-parse','origin/main');
  const head = repo('rev-parse','HEAD');
  const bare = join(temp,'server');
  git('init','--bare','-b','main','-q',bare);
  repo('remote','set-url','origin',bare);
  repo('push','-q','origin',base+':refs/heads/main');
  const real = execFileSync('sh',['-c','command -v git'],{env,encoding:'utf8'}).trim();
  writeFileSync(join(temp,'git'), [
    '#!/bin/sh', 'if [ "$1" = remote ] && [ "$2" = get-url ]; then',
    '  echo https://github.com/example/dune-fixture.git', '  exit 0', 'fi',
    'exec "$REAL" "$@"','',
  ].join('\n'), {mode:0o700});
  writeFileSync(join(temp,'gh'), [
    '#!/usr/bin/env node',
    'const fs=require("node:fs"), assert=require("node:assert/strict");',
    'const {FIXTURE,BASE,HEAD}=process.env; const a=process.argv.slice(2);',
    'assert.deepEqual(a.slice(0,4),["api","--hostname","github.com","--method"]);',
    'assert.ok(a[5].startsWith("repos/example/dune-fixture/pulls"));',
    'if(a[4]==="GET") console.log(fs.existsSync(FIXTURE)?"["+fs.readFileSync(FIXTURE,"utf8")+"]":"[]");',
    'else {assert.equal(a[4],"POST"); const data=JSON.parse(fs.readFileSync(0,"utf8"));',
    'assert.equal(data.head,"feature/price-preview");assert.equal(data.base,"main");',
    'const repo={full_name:"example/dune-fixture"};',
    'const out=JSON.stringify({...data,state:"open",number:1,html_url:"https://github.com/example/dune-fixture/pull/1",',
    'base:{ref:data.base,sha:BASE,repo},head:{ref:data.head,sha:HEAD,repo}});',
    'fs.writeFileSync(FIXTURE,out,{flag:"wx"}); console.log(out);}',
  ].join('\n'), {mode:0o700});
  const cwd = join(temp,'work');
  const run = () => JSON.parse(execFileSync(process.execPath,[
    'tools/delivery/cli.mjs','publish','price-preview','github','--confirm',
  ],{cwd,encoding:'utf8',env:{...env,PATH:temp+':'+env.PATH,REAL:real,BASE:base,HEAD:head}}));
  const first = run();
  const retry = run();
  assert.ok(first.created && !retry.created && first.number === retry.number && retry.head === head);
  assert.equal(git('--git-dir',bare,'rev-parse',branch),head);
  assert.equal(git('--git-dir',bare,'rev-parse','main'),base);
  const pr=JSON.parse(readFileSync(env.FIXTURE,'utf8'));
  const doc=readFileSync(join(cwd,'.features/price-preview/PR.md'),'utf8').trim();
  assert.equal('# '+pr.title+'\n'+pr.body.trim(),doc.replace(/\n\n/,'\n'));
  console.log(JSON.stringify({provider:'local Git + simulated GitHub API',base,head,firstCreated:first.created,
    retryCreated:retry.created, sameBody:true, merged:false},null,2));
} finally {rmSync(temp,{recursive:true,force:true});}
