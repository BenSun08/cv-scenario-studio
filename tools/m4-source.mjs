import { execFileSync } from 'node:child_process';

// Git can report an unrelated clean parent for a scratch build inside
// ignored test output. Only a root checkout can identify the tested tree.
export function sourceInfo() {
  const git = (...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
  if (git('rev-parse','--show-prefix')) return {revision:null,dirty:true};
  return {revision:git('rev-parse','HEAD'),dirty:!!git('status','--porcelain')};
}
