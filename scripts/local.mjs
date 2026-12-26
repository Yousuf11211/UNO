import { randomInt } from 'node:crypto'
import { writeFileSync, existsSync } from 'node:fs'
if (!existsSync('.dev.vars')) {
  writeFileSync('.dev.vars', 'CHEAT_PIN=' + randomInt(100000, 1000000) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })
  console.log('Created a local-only PIN in .dev.vars')
}
