const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');

const calculatorPath = resolve(__dirname, '../src/utils/agreementCalculator.ts');
const source = readFileSync(calculatorPath, 'utf8');
const { outputText } = ts.transpileModule(source, {
  fileName: calculatorPath,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const calculator = {};
new Function('exports', outputText)(calculator);
const { calculateAgreement } = calculator;

function assertSchedule(paymentFrequency, startDate, dueDate, expectedDates, expectedAmounts) {
  const result = calculateAgreement({ principalAmount: 100, paymentFrequency, startDate, dueDate });
  assert.equal(result.isValid, true, result.errors.join('; '));
  assert.equal(result.numberOfPayments, expectedDates.length);
  assert.deepEqual(result.paymentSchedule.map(({ due_date }) => due_date), expectedDates);
  assert.deepEqual(result.paymentSchedule.map(({ amount }) => amount), expectedAmounts);
  assert.equal(result.paymentSchedule.reduce((sum, { amount }) => sum + Math.round(100 * amount), 0), 10000);
}

test('monthly payment does not exceed a mid-month maturity date', () => {
  assertSchedule('monthly', '2027-01-31', '2027-02-15', ['2027-02-15'], [100]);
});

test('monthly payments preserve leap day and the original month-end cadence', () => {
  assertSchedule('monthly', '2028-01-31', '2028-02-29', ['2028-02-29'], [100]);
  assertSchedule('monthly', '2027-01-31', '2027-04-30', ['2027-02-28', '2027-03-31', '2027-04-30'], [33.33, 33.33, 33.34]);
});

test('weekly and biweekly schedules stop on an off-cycle maturity date', () => {
  assertSchedule('weekly', '2027-01-01', '2027-01-11', ['2027-01-08', '2027-01-11'], [50, 50]);
  assertSchedule('biweekly', '2027-01-01', '2027-01-11', ['2027-01-11'], [100]);
});

test('a daylight-saving fall-back does not add a weekly or biweekly installment', () => {
  const originalTimeZone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    assertSchedule('weekly', '2027-11-01', '2027-11-08', ['2027-11-08'], [100]);
    assertSchedule('biweekly', '2027-11-01', '2027-11-15', ['2027-11-15'], [100]);
  } finally {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
  }
});

test('a one-off payment uses the explicit maturity date', () => {
  assertSchedule('once', '2027-01-01', '2027-01-11', ['2027-01-11'], [100]);
});

test('an agreement with a maturity date before its start remains invalid', () => {
  const result = calculateAgreement({
    principalAmount: 100,
    paymentFrequency: 'monthly',
    startDate: '2027-01-31',
    dueDate: '2027-01-30',
  });
  assert.equal(result.isValid, false);
  assert.deepEqual(result.paymentSchedule, []);
});
