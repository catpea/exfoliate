export class TestClass {
  constructor() {
    console.log('a');
    console.log('b');
    console.log('c');
    console.log('d');
  }
  calculate() {
    let result$1;
    result$1 = 5 + 3;
    const result = result$1;
    console.log('Result:', result);
    return result;
  }
  processValue(input) {
    let result$1;
    const multiplier = 2;
    const processed = input * multiplier;
    result$1 = processed;
    const result = result$1;
    console.log('Processed:', result);
    return result;
  }
  shadowTest() {
    const temp = 5;
    let result$1;
    const temp$1 = temp + 10;
    result$1 = temp$1;
    const result = result$1;
    console.log('Shadow result:', temp, result);
    return result;
  }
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
  nestedCalculation(input) {
    let result$3;
    let result$2;
    let result$1;
    result$1 = (input * 2 + 1) * 2;
    const intermediate = result$1;
    result$2 = intermediate + 5;
    const result = result$2;
    result$3 = result - 1;
    const final = result$3;
    console.log('Nested result:', final);
    return final;
  }
  validate(num) {
    let result$1;
    let returned_result$1 = false;
    if (!returned_result$1) {
      if (num < 0) {
        result$1 = false;
        returned_result$1 = true;
      }
    }
    if (!returned_result$1) {
      if (num > 100) {
        result$1 = false;
        returned_result$1 = true;
      }
    }
    if (!returned_result$1) {
      result$1 = true;
    }
    const isValid = result$1;
    if (isValid) {
      console.log('Valid:', num);
    } else {
      console.log('Invalid:', num);
    }
    return isValid;
  }
  analyzeItems(data) {
    let result$1;
    const filtered = data.filter((x) => x > 0);
    const sum = filtered.reduce((acc, val) => acc + val, 0);
    const average = sum / filtered.length;
    result$1 = {
      sum,
      average,
      count: filtered.length
    };
    const stats = result$1;
    console.log('Stats:', stats);
    return stats;
  }
  _multiple_a() {
    console.log('multiple_a');
  }
  chainedMixed1() {
    console.log('once1');
    console.log('once2');
    this._multiple_a();
    console.log('chainedMixed1');
  }
  chainedMixed2() {
    this._multiple_a();
    console.log('chainedMixed2');
  }
  alreadyFlat() {
    console.log('This method is already flat');
    const x = 42;
    return x;
  }
}
export function calculateArea(width, height) {
  let result$1;
  result$1 = width * height;
  const area = result$1;
  console.log('Area:', area);
  return area;
}
export function greet(person) {
  let result$1;
  result$1 = `Hello, ${person}!`;
  const message = result$1;
  console.log(message);
  return message;
}
