import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const target = 'x86_64-pc-windows-gnullvm';
const cargo = process.env.CARGO_HOME || join(homedir(), '.cargo');
const options = [
  '--remap-path-prefix=' + process.cwd() + '=/studio',
  '--remap-path-prefix=' + join(cargo, 'registry', 'src') + '=/rust/deps',
  '-C', 'link-arg=-Wl,--no-insert-timestamp',
];
execFileSync('x86_64-w64-mingw32-clang', ['--version'], { stdio: 'inherit' });
execFileSync('cargo', ['build', '--locked', '--release', '--target', target, '--manifest-path',
  'apps/studio/src-tauri/Cargo.toml'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER: 'x86_64-w64-mingw32-clang',
    CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_AR: 'x86_64-w64-mingw32-ar',
    CARGO_ENCODED_RUSTFLAGS: options.join('\x1f'),
  },
});
