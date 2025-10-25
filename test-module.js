// Test module for function inlining
// This module contains various scenarios to test the inliner

export class TestClass {
  // Scenario 1: Simple constructor chain (from your example)
  constructor() {
    this._super_C_constructor();
    console.log('d');
  }

  _super_A_constructor() {
    console.log('a');
  }

  _super_B_constructor() {
    this._super_A_constructor();
    console.log('b');
  }

  _super_C_constructor() {
    this._super_B_constructor();
    console.log('c');
  }

  // Scenario 2: Method with parameters
  _helper_add(x, y) {
    return x + y;
  }

  calculate() {
    const result = this._helper_add(5, 3);
    console.log('Result:', result);
    return result;
  }

  // Scenario 3: Method with local variables
  _helper_process(value) {
    const multiplier = 2;
    const processed = value * multiplier;
    return processed;
  }

  processValue(input) {
    const result = this._helper_process(input);
    console.log('Processed:', result);
    return result;
  }

  // Scenario 4: Variable shadowing
  _helper_shadow(x) {
    const temp = x + 10;
    return temp;
  }

  shadowTest() {
    const temp = 5; // This will conflict with temp in _helper_shadow
    const result = this._helper_shadow(temp);
    console.log('Shadow result:', temp, result);
    return result;
  }

  // Scenario 5: Method called multiple times (should NOT be inlined)
  _reusable_log(message) {
    console.log('[LOG]', message);
  }

  method1() {
    this._reusable_log('From method1');
    return 1;
  }

  method2() {
    this._reusable_log('From method2');
    return 2;
  }

  method3() {
    this._reusable_log('From method3');
    return 3;
  }

  // Scenario 6: Nested calls with parameters
  _level1(a) {
    return a * 2;
  }

  _level2(b) {
    const intermediate = this._level1(b + 1);
    return intermediate + 5;
  }

  _level3(c) {
    const result = this._level2(c * 2);
    return result - 1;
  }

  nestedCalculation(input) {
    const final = this._level3(input);
    console.log('Nested result:', final);
    return final;
  }

  // Scenario 7: Early return
  _helper_validate(value) {
    if (value < 0) {
      return false;
    }
    if (value > 100) {
      return false;
    }
    return true;
  }

  validate(num) {
    const isValid = this._helper_validate(num);
    if (isValid) {
      console.log('Valid:', num);
    } else {
      console.log('Invalid:', num);
    }
    return isValid;
  }

  // Scenario 8: Method with multiple statements and complex logic
  _helper_complex(items) {
    const filtered = items.filter(x => x > 0);
    const sum = filtered.reduce((acc, val) => acc + val, 0);
    const average = sum / filtered.length;
    return { sum, average, count: filtered.length };
  }

  analyzeItems(data) {
    const stats = this._helper_complex(data);
    console.log('Stats:', stats);
    return stats;
  }

  // Scenario 9: Chain with mixed single/multiple calls
  _once1() {
    console.log('once1');
  }

  _once2() {
    this._once1();
    console.log('once2');
  }

  _multiple_a() {
    console.log('multiple_a');
  }

  chainedMixed1() {
    this._once2();
    this._multiple_a();
    console.log('chainedMixed1');
  }

  chainedMixed2() {
    this._multiple_a();
    console.log('chainedMixed2');
  }

  // Scenario 10: No inlining needed (already flat)
  alreadyFlat() {
    console.log('This method is already flat');
    const x = 42;
    return x;
  }
}

// Additional test: Module-level functions
function _helper_multiply(a, b) {
  return a * b;
}

export function calculateArea(width, height) {
  const area = _helper_multiply(width, height);
  console.log('Area:', area);
  return area;
}

function _helper_greeting(name) {
  return `Hello, ${name}!`;
}

export function greet(person) {
  const message = _helper_greeting(person);
  console.log(message);
  return message;
}
