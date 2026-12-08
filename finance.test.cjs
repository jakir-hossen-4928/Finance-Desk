const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sheets = new Map();
const properties = new Map();
const book = {
  getId: () => 'test-sheet',
  getSheetByName: name => sheets.get(name),
  setSpreadsheetTimeZone: timezone => { book.timezone = timezone; },
  insertSheet(name) {
    const rows = [];
    const sheet = {
      rows,
      getLastRow: () => rows.length,
      getMaxRows: () => 1000,
      setFrozenRows() {},
      setColumnWidths() {},
      deleteRow(row) { rows.splice(row - 1, 1); },
      getRange(row, column, height, width) {
        return {
          getValues: () => Array.from({length: height}, (_, y) =>
            Array.from({length: width}, (_, x) => rows[row - 1 + y]?.[column - 1 + x] ?? '')),
          setValues(values) {
            values.forEach((cells, y) => {
              const target = rows[row - 1 + y] ||= [];
              cells.forEach((value, x) => { target[column - 1 + x] = value; });
            });
            return this;
          },
          setBackground() { return this; },
          setFontColor() { return this; },
          setFontWeight() { return this; },
          setNumberFormat() {},
          setDataValidation() {},
        };
      },
    };
    sheets.set(name, sheet);
    return sheet;
  },
};
let uuid = 0;
const context = vm.createContext({
  console,
  SpreadsheetApp: {
    getActiveSpreadsheet: () => book, openById: () => book, flush() {},
    newDataValidation: () => ({
      requireValueInList() { return this; }, setAllowInvalid() { return this; }, build() {},
    }),
  },
  PropertiesService: {getScriptProperties: () => ({
    getProperty: key => properties.get(key), setProperty: (key,value) => properties.set(key,value),
  })},
  LockService: {getScriptLock: () => ({waitLock() {}, releaseLock() {}})},
  Utilities: {getUuid: () => 'uuid-' + ++uuid, formatDate: () => '2026-12-03T10:00:00'},
});
const read = name => fs.readFileSync(path.join(__dirname,name),'utf8').replace(/^\uFEFF/,'');
vm.runInContext(read('Code.gs'),context);
const {setupDatabase, saveFinance, getFinance, deleteFinance, runRecurring, nextDue_} = context;
setupDatabase();
assert.equal(sheets.size,8);
assert.equal(book.timezone,'Asia/Riyadh');
assert.equal(getFinance().accounts.length,4);
assert.equal(getFinance().categories.length,27);
assert.equal(getFinance().settings.theme,'Light');
const settingsSheet = sheets.get('Settings');
settingsSheet.rows[0].length = settingsSheet.rows[1].length = 7;
setupDatabase();
assert.equal(settingsSheet.rows[0][7], 'Sending Country');
assert.equal(getFinance().settings.sendingCountry, 'SA');
assert.equal(getFinance().settings.receivingCountry, 'BD');
const settings = {...getFinance().settings, sendingCountry:'US', receivingCountry:'PH', theme:'Dark'};
assert.throws(() => saveFinance('settings',{...settings, receivingCountry:'invalid'}));
saveFinance('settings',settings);
assert.equal(getFinance().settings.sendingCountry,'US');
assert.equal(getFinance().settings.receivingCountry,'PH');
assert.equal(getFinance().settings.language,'English');
assert.throws(() => saveFinance('settings',{...settings, language:'French'}));
saveFinance('settings',{...settings, language:'Arabic'});
assert.equal(getFinance().settings.language,'Arabic');
saveFinance('settings',settings);
assert.equal(getFinance().settings.language,'English');
assert.throws(() => saveFinance('transactions',{type:'Income', currency:'SAR', amount:10,date:'2026-02-30'}),/valid date/);
saveFinance('categories',{id:'expense-0', name:'Housing',type:'Expense',status:'Active'});
setupDatabase();
assert.equal(getFinance().categories.length,27);
assert.equal(getFinance().categories.find(c => c.id === 'expense-0').name,'Housing');

const add = transaction => saveFinance('transactions',{date:'2026-12-01',currency:'SAR',...transaction});
add({type:'Income',category:'income-0',amount:1000,destination:'account-0'});
const expense = add({type:'Expense',category:'expense-0',amount:50,currency:'USD',rate:3.75,source:'account-0'});
assert.equal(getFinance().transactions.find(t => t.id === expense).base,187.5);
const goal = saveFinance('goals',{name:'Emergency Fund',target:100,initial:0});
const deposit = add({type:'Savings Deposit',amount:120,source:'account-0',destination:'account-3',goal});
assert.equal(getFinance().goals[0].status,'Completed');
const withdrawal = add({type:'Savings Withdrawal',amount:35,source:'account-3',destination:'account-0',goal});
assert.equal(getFinance().goals[0].status,'Active');
assert.equal(getFinance().goals[0].saved,85);
assert.throws(() => deleteFinance('transactions',deposit),/overdraw/);
assert.throws(() => add({type:'Savings Withdrawal',date:'2026-11-30',amount:1,source:'account-3',destination:'account-0',goal}),/overdraw/);
deleteFinance('transactions',withdrawal);
assert.equal(getFinance().goals[0].status,'Completed');
const budget = {month:12,year:2026,category:'expense-0',amount:250};
saveFinance('budgets',budget);
assert.throws(() => saveFinance('budgets',budget),/already exists/);
assert.equal(nextDue_('2024-01-31','Monthly'),'2024-02-29');
assert.equal(nextDue_('2024-02-29','Yearly'),'2025-02-28');
const recurring = saveFinance('recurring',{date:'2026-12-01',type:'Expense',category:'expense-1',account:'account-0',amount:25,frequency:'Weekly',status:'Active'});
assert.equal(runRecurring().count,1);
sheets.get('Recurring Transactions').rows[1][6] = '2026-12-01';
assert.equal(runRecurring().count,0);
assert.equal(getFinance().transactions.filter(t => t.id === recurring+'-2026-12-01').length,1);
setupDatabase();
assert.equal(getFinance().transactions.length,4);

const html = read('Index.html');
const client = html.split('<script>').at(-1).split('</script>')[0];
const documentStub = {documentElement:{}, querySelectorAll:()=>[], getElementById:()=>({setAttribute(){}})};
const clientContext = vm.createContext({fixture:getFinance(), document:documentStub});
vm.runInContext(client.slice(0,client.indexOf("document.addEventListener('input'")) + `
  data = fixture;
  period = {month:12,year:2026};
  result = summary();
`,clientContext);
const result = clientContext.result;
assert.equal(result.income,1000);
assert.equal(result.expense,212.5);
assert.equal(result.available,667.5);
assert.equal(result.total,787.5);
assert.equal(result.deposited,120);
assert.equal(result.budgetRemaining,62.5);
assert.equal(result.incomeGrowth,null);
add({type:'Expense',category:'expense-11',amount:200,source:'account-0'});
add({date:'2026-11-30',type:'Income',category:'income-0',amount:800,destination:'account-0'});
add({type:'Expense',category:'expense-0',amount:75,source:'account-0'});
clientContext.fixture = getFinance();
vm.runInContext(`
  data = fixture;
  result = summary();
  remittanceTotal = sum(remittanceRecords(result.current),'Expense');
  firstFiscalMonth = fiscalSeries()[0].label;
`,clientContext);
assert.equal(clientContext.remittanceTotal,200);
assert.equal(clientContext.result.expense,487.5);
assert.equal(clientContext.result.budgetRemaining,-12.5);
assert.equal(clientContext.result.incomeGrowth,0.25);
assert.equal(clientContext.firstFiscalMonth,'Jan 2026');
// Arabic locale: right-to-left document, Saudi month names, Western digits, flipped flow arrows.
vm.runInContext(`setLang('Arabic'); data=fixture; period={month:12,year:2026};
  arabicDashboard=dashboard(summary()); arabicMoney=money(1234.5); arabicFlow=flow(); arabicMonth=months[0];
  arabicTable=transactionTable(summary().current,false);`,clientContext);
assert.equal(clientContext.document.documentElement.dir,'rtl');
assert.equal(clientContext.document.documentElement.lang,'ar');
assert.ok(/[؀-ۿ]/.test(clientContext.arabicDashboard));
assert.ok(clientContext.arabicDashboard.includes('المتاح للإنفاق'));
assert.ok(!clientContext.arabicDashboard.includes('Available to spend'));
assert.ok(clientContext.arabicMoney.includes('1,234.50') && clientContext.arabicMoney.includes('SAR'));
assert.ok(!/[؀-ۿ]/.test(clientContext.arabicMoney));
assert.equal(clientContext.arabicFlow,' ← ');
assert.equal(clientContext.arabicMonth,'يناير');
assert.ok(clientContext.arabicTable.includes('التاريخ'));
vm.runInContext(`setLang('English');`,clientContext);
assert.equal(clientContext.document.documentElement.dir,'ltr');
assert.equal(clientContext.document.documentElement.lang,'en');
for (const [currency, amount, rate, expected] of [
  ['PHP',1000,0.064,64], ['IDR',100000,0.00023,23], ['PKR',2500,0.0134,33.5],
]) {
  assert.ok(getFinance().currencies.includes(currency));
  const id = add({type:'Expense',category:'expense-1',currency,amount,rate,source:'account-0'});
  assert.equal(getFinance().transactions.find(t => t.id === id).base,expected);
  deleteFinance('transactions',id);
}
settingsSheet.rows[0].length = settingsSheet.rows[1].length = 9;
setupDatabase();
assert.equal(getFinance().settings.receivingCountry,'PH');
const loanSettings = {...getFinance().settings, loanOpening:250.30, loanMonthly:200, loanStart:'2026-12-01'};
saveFinance('settings',loanSettings);
const repayment = add({type:'Expense',category:'expense-18',amount:150.10,source:'account-0'});
const transactionSheet = sheets.get('Transactions');
transactionSheet.rows.forEach(row => { row.length = 15; });
setupDatabase();
setupDatabase();
assert.equal(getFinance().loans.length,1);
assert.equal(transactionSheet.rows[0][15],'Loan ID');

const second = saveFinance('loans',{name:'Second lender',opening:900,monthly:100,date:'2026-12-01'});
const paySecond = {type:'Expense',category:'expense-18',amount:75,source:'account-0',loan:second};
const secondPayment = add(paySecond);
assert.equal(getFinance().transactions.find(t => t.id === secondPayment).loan,second);
assert.throws(() => add({...paySecond,loan:'missing'}),/valid loan/);
assert.throws(() => add({...paySecond,date:'2026-11-30'}),/valid loan/);
assert.throws(() => add({...paySecond,category:'expense-0'}),/valid loan/);
clientContext.fixture = getFinance();
vm.runInContext(`
  data = fixture;
  decemberLoan = loanSummary(data.loans[0]);
  secondLoan = loanSummary(data.loans[1]);
  period = {month:1,year:2027};
  januaryLoan = loanSummary(data.loans[0]);
`,clientContext);
assert.equal(clientContext.decemberLoan.paid,150.10);
assert.equal(clientContext.decemberLoan.left,49.90);
assert.equal(clientContext.decemberLoan.balance,100.20);
assert.equal(clientContext.secondLoan.paid,75);
assert.equal(clientContext.secondLoan.left,25);
assert.equal(clientContext.secondLoan.balance,825);
assert.equal(clientContext.januaryLoan.due,100.20);
assert.equal(clientContext.januaryLoan.paid,0);
// Simulate an upgrade with an existing same-currency repayment.
sheets.get('Loans').rows.forEach(row => { row.length = 5; });
transactionSheet.rows.forEach(row => { row.length = 16; });
setupDatabase();
assert.equal(getFinance().loans.find(loan => loan.id === second).currency,'SAR');
assert.equal(getFinance().transactions.find(t => t.id === secondPayment).loan,second);
const bdt = saveFinance('loans',{name:'BDT lender',currency:'BDT',opening:10000,monthly:'',date:'2026-12-01'});
const crossCurrency = {...paySecond,loan:bdt,amount:100};
assert.throws(() => add(crossCurrency),/valid number/);
const bdtPayment = add({...crossCurrency,loanCredit:3200});
const directPayment = add({...crossCurrency,currency:'BDT',amount:800,rate:0.03});
const state = getFinance();
assert.equal(state.transactions.find(t => t.id === bdtPayment).base,100);
assert.equal(state.transactions.find(t => t.id === bdtPayment).loanCredit,3200);
assert.equal(state.transactions.find(t => t.id === directPayment).loanCredit,800);
assert.throws(() => saveFinance('loans',{...state.loans.find(loan => loan.id === bdt),currency:'SAR'}),/cannot change/);
clientContext.fixture = state;
vm.runInContext(`
  data = fixture;
  period = {month:12,year:2026};
  bdtLoan = loanSummary(data.loans.find(loan => loan.currency === 'BDT'));
  totals = loanTotals(data.loans.map(loan => ({loan,...loanSummary(loan)})));
`,clientContext);
assert.equal(clientContext.bdtLoan.paid,4000);
assert.equal(clientContext.bdtLoan.due,0);
assert.equal(clientContext.bdtLoan.monthlyPayments.length,2);
assert.equal(clientContext.januaryLoan.monthlyPayments.length,0);
assert.equal(clientContext.bdtLoan.balance,6000);
assert.equal(clientContext.totals.size,2);
assert.equal(clientContext.totals.get('BDT').borrowed,1000000);
assert.equal(clientContext.totals.get('BDT').totalPaid,400000);
assert.equal(clientContext.totals.get('BDT').balance,600000);
assert.equal(clientContext.totals.get('SAR').count,2);
deleteFinance('transactions',bdtPayment);
deleteFinance('transactions',directPayment);
for (const id of [repayment,secondPayment]) deleteFinance('transactions',id);
new vm.Script(client);
assert.equal(JSON.parse(read('appsscript.json')).webapp.access,'MYSELF');
console.log('Finance assertions passed.');

if (process.argv.includes('--serve')) {
  const google = 'window.google = {script:{run:{withSuccessHandler(success) { return {withFailureHandler(failure) { return new Proxy({}, {get: (_,method) => async (...args) => { try { const response = await fetch("/rpc",{method:"POST",body:JSON.stringify({method,args})}); const result = await response.json(); if (!response.ok) throw new Error(result.error); success(result.value); } catch(error) { failure(error); } }}); }}; }}}};';
  sheets.get('Loans').rows.splice(1);
  saveFinance('settings',{...loanSettings,loanOpening:0,loanMonthly:0});
  require('node:http').createServer(async (request,response) => {
    if (request.url === '/rpc' && request.method === 'POST') {
      try {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const {method,args} = JSON.parse(Buffer.concat(chunks));
        const routes = {getFinance,saveFinance,deleteFinance,runRecurring};
        if (!Object.hasOwn(routes,method)) throw new Error('Unknown method.');
        response.end(JSON.stringify({value:routes[method](...args)}));
      } catch (error) {
        response.statusCode = 400;
        response.end(JSON.stringify({error:error.message}));
      }
      return;
    }
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.end(html.replace('<head>','<head><script>'+google+'</script>'));
  }).listen(8743,'127.0.0.1', () => console.log('Mock app at http://127.0.0.1:8743'));
}
