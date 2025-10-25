import { readFileSync, writeFileSync } from 'fs';
import { inline } from './index.js';

async function main() {
  try {
    // Read the test module
    const testCode = readFileSync('./test-module.js', 'utf-8');

    console.log('Original code length:', testCode.length, 'characters\n');

    // Run the inliner
    const inlinedCode = await inline(testCode);

    // Write the output
    writeFileSync('./test-module-inlined.js', inlinedCode);

    console.log('=== Inlining Complete ===');
    console.log('Output written to: test-module-inlined.js');
    console.log('Inlined code length:', inlinedCode.length, 'characters');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

main();
