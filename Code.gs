const SCHEMA = {
  transactions: ['Transactions', 'Transaction ID|Date|Transaction Type|Category|Amount|Currency|Exchange Rate to Base Currency|Amount in Base Currency|Source Account|Destination Account|Description|Payment Method|Savings Goal ID|Created At|Updated At|Loan ID|Amount Credited to Loan', 'id date type category amount currency rate base source destination description payment goal created updated loan loanCredit'],
  accounts: ['Accounts', 'Account ID|Account Name|Account Type|Currency|Opening Balance|Status|Created At', 'id name type currency opening status created'],
  categories: ['Categories', 'Category ID|Category Name|Transaction Type|Icon|Color|Status', 'id name type icon color status'],
  budgets: ['Monthly Budgets', 'Budget ID|Month|Year|Category|Budget Amount|Notes', 'id month year category amount notes'],
  goals: ['Savings Goals', 'Goal ID|Goal Name|Target Amount|Initial Saved Amount|Target Date|Description|Status|Created At', 'id name target initial date description status created'],
  recurring: ['Recurring Transactions', 'Recurring ID|Transaction Type|Category|Amount|Account|Frequency|Next Due Date|Description|Status', 'id type category amount account frequency date description status'],
  loans: ['Loans', 'Loan ID|Lender|Opening Balance|Monthly Installment|Tracking Start|Original Currency', 'id name opening monthly date currency'],
  settings: ['Settings', 'User Name|Base Currency|Timezone|Theme|Date Format|Monthly Savings Target|Financial Year Start|Sending Country|Receiving Country|Loan Opening Balance|Loan Monthly Payment|Loan Tracking Start|Language', 'name currency timezone theme format target yearStart sendingCountry receivingCountry loanOpening loanMonthly loanStart language'],
};
const LEGACY_LOAN = 'legacy-loan';
const TZ = 'Asia/Riyadh';
const CURRENCIES = ['SAR', 'BDT', 'PHP', 'IDR', 'PKR', 'INR', 'NPR', 'LKR', 'EGP', 'SDG', 'ETB', 'KES', 'UGX', 'USD'];
const COUNTRY_CURRENCIES = {
  SA: 'SAR', BD: 'BDT', PH: 'PHP', ID: 'IDR', PK: 'PKR', IN: 'INR', NP: 'NPR',
  LK: 'LKR', EG: 'EGP', SD: 'SDG', ET: 'ETB', KE: 'KES', UG: 'UGX', US: 'USD',
};
const TYPES = ['Income', 'Expense', 'Savings Deposit', 'Savings Withdrawal', 'Account Transfer'];
const ACCOUNT_TYPES = ['Cash', 'Bank', 'Wallet', 'Savings'];
const FREQUENCIES = ['Weekly', 'Monthly', 'Yearly'];
const STATUSES = ['Active', 'Inactive'];
const THEMES = ['Light', 'Dark', 'System'];
const FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];
const LANGUAGES = ['English', 'Arabic'];
const DEFAULT_CATEGORIES = {
  Income: 'Monthly Salary|Freelancing|Business Income|Overtime|Bonus|Commission|Gifts|Other Income',
  Expense: 'Room Rent|Food and Groceries|Restaurants|Transportation|Electricity|Water Bills|Internet|Mobile Recharge|Shopping|Healthcare|Family Support|Money Sent to Bangladesh|Subscriptions|Entertainment|Education|Travel|Electronics|Other Expenses|Loan Repayment',
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('Finance Desk')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function setupDatabase() {
  return locked_(() => {
    const book = SpreadsheetApp.getActiveSpreadsheet() || book_();
    const props = PropertiesService.getScriptProperties();
    const existing = props.getProperty('FINANCE_SHEET_ID');
    if (existing && existing !== book.getId()) throw new Error('This script already uses another spreadsheet.');
    for (const [name, header] of Object.values(SCHEMA)) {
      const columns = header.split('|');
      const sheet = book.getSheetByName(name) || book.insertSheet(name);
      if (sheet.getLastRow()) {
        const found = sheet.getRange(1, 1, 1, columns.length).getValues()[0];
        const priorWidths = name === 'Settings' ? [9, 7] : name === 'Transactions' ? [16, 15] : name === 'Loans' ? [5] : [];
        const legacyWidth = priorWidths.find(width =>
          columns.every((column, i) => found[i] === (i < width ? column : '')));
        if (legacyWidth) {
          const addedColumns = columns.slice(legacyWidth);
          const existingCells = sheet.getRange(1, legacyWidth + 1, sheet.getLastRow(), addedColumns.length).getValues();
          if (existingCells.some(row => row.some(value => value !== ''))) throw new Error('Unexpected cells in ' + name + '. Existing cells were preserved.');
          sheet.getRange(1, legacyWidth + 1, 1, addedColumns.length).setValues([addedColumns])
            .setBackground('#12362f').setFontColor('#ffffff').setFontWeight('bold');
        } else if (columns.some((column, i) => column !== found[i])) {
          throw new Error('Unexpected headers in ' + name + '. Existing cells were preserved.');
        }
      } else {
        sheet.getRange(1, 1, 1, columns.length).setValues([columns])
          .setBackground('#12362f').setFontColor('#ffffff').setFontWeight('bold');
        sheet.setFrozenRows(1);
        sheet.setColumnWidths(1, columns.length, 165);
      }
    }
    if (!read_(book, 'settings').length) write_(book, 'settings', {
      name: '', currency: 'SAR', timezone: TZ, theme: 'Light', format: FORMATS[0], target: 0, yearStart: 1, language: LANGUAGES[0],
    }, 2);
    const settings = read_(book, 'settings')[0];
    if (settings.loanOpening > 0 && !read_(book, 'loans').some(loan => loan.id === LEGACY_LOAN)) {
      write_(book, 'loans', {
        id: LEGACY_LOAN, name: 'Existing loan', opening: settings.loanOpening,
        monthly: settings.loanMonthly, date: settings.loanStart,
      });
    }
    if (!read_(book, 'accounts').length) {
      ['Cash', 'Bank Account', 'Digital Wallet', 'Savings Account'].forEach((name, i) =>
        write_(book, 'accounts', { id: 'account-' + i, name, type: ACCOUNT_TYPES[i], currency: settings.currency, opening: 0, status: 'Active', created: now_() }));
    }
    const categories = read_(book, 'categories');
    for (const [type, names] of Object.entries(DEFAULT_CATEGORIES)) {
      names.split('|').forEach((name, i) => {
        const id = type.toLowerCase() + '-' + i;
        if (!categories.some(c => c.id === id || (c.type === type && String(c.name).toLowerCase() === name.toLowerCase()))) {
          write_(book, 'categories', { id, name, type, icon: type === 'Income' ? 'arrow-down-left' : 'receipt', color: type === 'Income' ? '#15755c' : '#ae542e', status: 'Active' });
        }
      });
    }
    for (const [key, columns] of Object.entries({
      transactions: { 2: '@', 5: '0.00', 7: '0.########', 8: '0.00', 17: '0.00' },
      accounts: { 5: '0.00' }, loans: { 3: '0.00', 4: '0.00', 5: '@' }, budgets: { 5: '0.00' },
      goals: { 3: '0.00', 4: '0.00', 5: '@' }, recurring: { 4: '0.00', 7: '@' }, settings: { 6: '0.00', 10: '0.00', 11: '0.00', 12: '@' },
    })) {
      const sheet = sheet_(book, key);
      for (const [column, format] of Object.entries(columns)) sheet.getRange(2, Number(column), sheet.getMaxRows() - 1).setNumberFormat(format);
    }
    for (const [key, column, values] of [
      ['loans', 6, CURRENCIES], ['transactions', 3, TYPES], ['transactions', 6, CURRENCIES], ['accounts', 3, ACCOUNT_TYPES],
      ['accounts', 4, CURRENCIES], ['accounts', 6, STATUSES], ['categories', 3, TYPES.slice(0, 2)],
      ['categories', 6, STATUSES], ['goals', 7, ['Active', 'Completed']], ['recurring', 2, TYPES.slice(0, 2)],
      ['recurring', 6, FREQUENCIES], ['recurring', 9, STATUSES], ['settings', 2, CURRENCIES],
      ['settings', 4, THEMES], ['settings', 5, FORMATS], ['settings', 14, LANGUAGES],
    ]) {
      const sheet = sheet_(book, key);
      sheet.getRange(2, column, sheet.getMaxRows() - 1)
        .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build());
    }
    book.setSpreadsheetTimeZone(TZ);
    props.setProperty('FINANCE_SHEET_ID', book.getId());
    return 'Database ready';
  });
}

function book_() {
  const id = PropertiesService.getScriptProperties().getProperty('FINANCE_SHEET_ID');
  if (!id) throw new Error('Run setupDatabase from the bound Apps Script editor first.');
  return SpreadsheetApp.openById(id);
}

function locked_(action) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return action();
  } finally {
    try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  }
}

function sheet_(book, key) {
  const name = SCHEMA[key][0];
  const sheet = book.getSheetByName(name);
  if (!sheet) throw new Error('Missing sheet "' + name + '". Run setupDatabase from the bound Apps Script editor and retry.');
  return sheet;
}

function read_(book, key) {
  const sheet = sheet_(book, key);
  const fields = SCHEMA[key][2].split(' ');
  const count = sheet.getLastRow() - 1;
  if (count < 1) return [];
  return sheet.getRange(2, 1, count, fields.length).getValues().map((cells, index) => {
    const item = { row: index + 2 };
    fields.forEach((field, i) => {
      const value = cells[i];
      item[field] = value instanceof Date
        ? Utilities.formatDate(value, TZ, ['date', 'loanStart'].includes(field) ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss")
        : value;
    });
    return item;
  }).filter(item => key === 'settings' ? Object.keys(item).some(field => field !== 'row' && item[field] !== '') : item.id !== '');
}

function write_(book, key, item, row) {
  const values = SCHEMA[key][2].split(' ').map(field => {
    const value = item[field] ?? '';
    return typeof value === 'string' && /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
  });
  const sheet = sheet_(book, key);
  if (!row) row = sheet.getLastRow() + 1;
  if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 100);
  sheet.getRange(row, 1, 1, values.length).setValues([values]);
}

function now_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd'T'HH:mm:ss"); }
function today_() { return now_().slice(0, 10); }
function round_(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }
function text_(value, limit = 120) {
  const result = String(value ?? '').trim();
  if (result.length > limit) throw new Error('Text exceeds ' + limit + ' characters.');
  return result;
}
function required_(value) {
  const result = text_(value);
  if (!result) throw new Error('Enter a name.');
  return result;
}
function number_(value, min = 0, max = 1e12) {
  const result = Number(value);
  if (String(value ?? '').trim() === '' || !Number.isFinite(result) || result < min || result > max) throw new Error('Enter a valid number in the allowed range.');
  return result;
}
function money_(value, min = 0) { return round_(number_(value, min)); }
function integer_(value, min, max) {
  const result = number_(value, min, max);
  if (!Number.isInteger(result)) throw new Error('Enter a whole number.');
  return result;
}
function option_(value, choices) {
  if (!choices.includes(value)) throw new Error('Choose a valid option.');
  return value;
}
function date_(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value || value < '1900-01-01' || value > '9998-12-31') throw new Error('Enter a valid date.');
  return value;
}
function state_(book) {
  const data = Object.fromEntries(Object.keys(SCHEMA).map(key => [key, read_(book, key)]));
  data.settings = data.settings[0];
  data.settings.sendingCountry = Object.hasOwn(COUNTRY_CURRENCIES, data.settings.sendingCountry) ? data.settings.sendingCountry : 'SA';
  data.settings.receivingCountry = Object.hasOwn(COUNTRY_CURRENCIES, data.settings.receivingCountry) ? data.settings.receivingCountry : 'BD';
  data.settings.language = LANGUAGES.includes(data.settings.language) ? data.settings.language : LANGUAGES[0];
  data.loans.forEach(loan => { loan.currency = loan.currency || data.settings.currency; });
  return data;
}
function account_(data, id, existing) {
  const account = data.accounts.find(a => a.id === id);
  if (!account || (account.status !== 'Active' && id !== existing)) throw new Error('Choose an active account.');
  return account;
}
function category_(data, id, type, existing) {
  if (!data.categories.some(c => c.id === id && c.type === type && (c.status === 'Active' || id === existing))) throw new Error('Choose an active category for this transaction type.');
  return id;
}

function getFinance() {
  return locked_(() => {
    const book = book_();
    const data = state_(book);
    data.goals = data.goals.map(goal => goalProgress_(goal, data.transactions));
    data.today = today_();
    for (const value of Object.values(data)) {
      if (Array.isArray(value)) value.forEach(item => delete item.row);
    }
    delete data.settings.row;
    data.currencies = CURRENCIES.slice();
    data.countryCurrencies = COUNTRY_CURRENCIES;
    return data;
  });
}

function goalProgress_(goal, transactions) {
  const saved = round_(Number(goal.initial) + transactions.filter(t => t.goal === goal.id)
    .reduce((sum, t) => sum + (t.type === 'Savings Deposit' ? Number(t.base) : t.type === 'Savings Withdrawal' ? -Number(t.base) : 0), 0));
  return { ...goal, saved, status: saved >= goal.target ? 'Completed' : 'Active' };
}

function validateGoalHistory_(goals, transactions) {
  for (const goal of goals) {
    let balance = Number(goal.initial);
    const daily = {};
    for (const t of transactions.filter(t => t.goal === goal.id)) {
      daily[t.date] = (daily[t.date] || 0) + (t.type === 'Savings Deposit' ? Number(t.base) : -Number(t.base));
    }
    for (const day of Object.keys(daily).sort()) {
      balance = round_(balance + daily[day]);
      if (balance < 0) throw new Error('This change would overdraw the savings goal on ' + day + '.');
    }
  }
}

function syncGoals_(book, goals, transactions) {
  for (const goal of goals) {
    const updated = goalProgress_(goal, transactions);
    if (updated.status !== goal.status) write_(book, 'goals', updated, goal.row);
  }
}

function isLoanCategory_(category) {
  return category.type === 'Expense' &&
    (category.id === 'expense-18' || category.name.toLowerCase() === 'loan repayment');
}

function transaction_(input, previous, data) {
  const [income, expense, deposit, withdrawal] = TYPES;
  const type = option_(input.type, TYPES);
  const currency = option_(input.currency, CURRENCIES);
  const rate = currency === data.settings.currency ? 1 : number_(input.rate, 0.00000001, 1e8);
  const amount = money_(input.amount, 0.01);
  const base = money_(round_(amount * rate), 0.01);
  const date = date_(input.date);
  if (date > today_()) throw new Error('Use today or an earlier date for posted transactions.');
  const source = type === income ? null : account_(data, input.source, previous?.source);
  const destination = type === expense ? null : account_(data, input.destination, previous?.destination);
  if (source && destination && source.id === destination.id) throw new Error('Choose different accounts.');
  if ((type === deposit && (destination.type !== 'Savings' || source.type === 'Savings')) ||
      (type === withdrawal && (source.type !== 'Savings' || destination.type === 'Savings'))) {
    throw new Error('Move money between a spending account and a savings account.');
  }
  const goal = type === deposit || type === withdrawal ? data.goals.find(g => g.id === input.goal) : null;
  if ((type === deposit || type === withdrawal) && !goal) throw new Error('Choose a savings goal.');
  const loan = data.loans.find(item => item.id === input.loan);
  if (input.loan && (!loan || type !== expense || date < loan.date ||
      !data.categories.some(c => c.id === input.category && isLoanCategory_(c)))) {
    throw new Error('Choose a valid loan and a repayment date on or after its tracking start.');
  }
  return {
    loan: loan?.id || '', loanCredit: loan ? (currency === loan.currency ? amount : money_(input.loanCredit, 0.01)) : '',
    type, currency, rate, amount, base, date, source: source?.id || '', destination: destination?.id || '',
    category: type === income || type === expense ? category_(data, input.category, type, previous?.category) : '',
    goal: goal?.id || '', description: text_(input.description, 1000), payment: text_(input.payment),
    created: previous?.created || now_(), updated: now_(),
  };
}

function saveFinance(key, input) {
  option_(key, Object.keys(SCHEMA));
  return locked_(() => {
    const book = book_();
    const data = state_(book);
    const previous = key === 'settings' ? data.settings : data[key].find(item => item.id === input.id);
    if (input.id && !previous) throw new Error('This record no longer exists. Refresh and try again.');
    const timestamp = now_();
    const id = previous?.id || Utilities.getUuid();
    let item;
    let transactions = data.transactions;
    switch (key) {
      case 'transactions':
        item = transaction_(input, previous, data);
        transactions = [...transactions.filter(t => t.id !== id), { ...item, id }];
        validateGoalHistory_(data.goals, transactions);
        break;
      case 'budgets':
        item = {
          month: integer_(input.month, 1, 12), year: integer_(input.year, 1900, 9998),
          category: category_(data, input.category, 'Expense', previous?.category),
          amount: money_(input.amount, 0.01), notes: text_(input.notes, 1000),
        };
        if (data.budgets.some(b => b.id !== id && b.month === item.month && b.year === item.year && b.category === item.category)) throw new Error('A budget already exists for that category and month.');
        break;
      case 'goals':
        item = {
          name: required_(input.name), target: money_(input.target, 0.01), initial: money_(input.initial || 0),
          date: input.date ? date_(input.date) : '', description: text_(input.description, 1000),
          created: previous?.created || timestamp,
        };
        validateGoalHistory_([{ ...item, id }], transactions);
        item.status = goalProgress_({ ...item, id }, transactions).status;
        break;
      case 'accounts':
        item = {
          name: required_(input.name), type: option_(input.type, ACCOUNT_TYPES), currency: data.settings.currency,
          opening: round_(number_(input.opening || 0, -1e12)), status: option_(input.status, STATUSES),
          created: previous?.created || timestamp,
        };
        if (previous && item.type !== previous.type && transactions.some(t => t.source === id || t.destination === id)) throw new Error('An account with transaction history must keep its type.');
        break;
      case 'categories':
        item = { name: required_(input.name), type: option_(input.type, TYPES.slice(0, 2)), icon: input.type === 'Income' ? 'arrow-down-left' : 'receipt', color: input.type === 'Income' ? '#15755c' : '#ae542e', status: option_(input.status, STATUSES) };
        if (previous && item.type !== previous.type) throw new Error('Create a new category to use another transaction type.');
        if (data.categories.some(c => c.id !== id && c.type === item.type && c.name.toLowerCase() === item.name.toLowerCase())) throw new Error('This category already exists.');
        break;
      case 'loans':
        item = {
          name: required_(input.name), opening: money_(input.opening, 0.01),
          currency: option_(input.currency ?? previous?.currency ?? data.settings.currency, CURRENCIES),
          monthly: money_(input.monthly === '' ? 0 : (input.monthly ?? previous?.monthly ?? 0)), date: date_(input.date),
        };
        if (previous && item.currency !== previous.currency && transactions.some(t =>
          t.loan === id || (id === LEGACY_LOAN && !t.loan && t.date >= previous.date &&
            data.categories.some(c => c.id === t.category && isLoanCategory_(c))))) {
          throw new Error('The loan currency cannot change after repayments are recorded.');
        }
        if (transactions.some(t => t.loan === id && t.date < item.date)) {
          throw new Error('The loan date must be on or before the first linked repayment.');
        }
        break;
      case 'recurring':
        item = {
          type: option_(input.type, TYPES.slice(0, 2)), amount: money_(input.amount, 0.01),
          account: account_(data, input.account, previous?.account).id, frequency: option_(input.frequency, FREQUENCIES),
          date: date_(input.date), description: text_(input.description, 1000), status: option_(input.status, STATUSES),
        };
        item.category = category_(data, input.category, item.type, previous?.category);
        break;
      case 'settings':
        item = {
          name: text_(input.name), currency: option_(input.currency, CURRENCIES), timezone: TZ,
          theme: option_(input.theme, THEMES), format: option_(input.format, FORMATS),
          target: money_(input.target || 0), yearStart: integer_(input.yearStart, 1, 12),
          sendingCountry: option_(input.sendingCountry ?? previous.sendingCountry, Object.keys(COUNTRY_CURRENCIES)),
          loanOpening: money_((input.loanOpening ?? previous.loanOpening) || 0),
          loanMonthly: money_((input.loanMonthly ?? previous.loanMonthly) || 0),
          loanStart: '',
          receivingCountry: option_(input.receivingCountry ?? previous.receivingCountry, Object.keys(COUNTRY_CURRENCIES)),
          language: option_(input.language ?? previous.language, LANGUAGES),
        };
        if (item.loanOpening) {
          if (!item.loanMonthly) throw new Error('Enter a positive monthly loan payment.');
          item.loanStart = date_(input.loanStart ?? previous.loanStart);
        } else if (item.loanMonthly) {
          throw new Error('Enter the loan opening balance.');
        }
        if (item.currency !== previous.currency) {
          if (transactions.length || data.budgets.length || data.goals.length || data.recurring.length || data.loans.length ||
              data.accounts.some(a => a.opening !== 0) || previous.target !== 0 || previous.loanOpening > 0) throw new Error('Base currency can be changed before entering monetary data.');
          data.accounts.forEach(a => write_(book, 'accounts', { ...a, currency: item.currency }, a.row));
        }
    }
    write_(book, key, { ...item, id }, previous?.row);
    if (key === 'transactions') syncGoals_(book, data.goals, transactions);
    return id;
  });
}

function deleteFinance(key, id) {
  option_(key, ['transactions', 'budgets', 'goals', 'recurring']);
  return locked_(() => {
    const book = book_();
    const data = state_(book);
    const item = data[key].find(record => record.id === id);
    if (!item) return;
    if (key === 'goals' && data.transactions.some(t => t.goal === id)) throw new Error('This goal has savings history. Remove its linked transactions first.');
    const transactions = key === 'transactions' ? data.transactions.filter(t => t.id !== id) : data.transactions;
    if (key === 'transactions') validateGoalHistory_(data.goals, transactions);
    sheet_(book, key).deleteRow(item.row);
    if (key === 'transactions') syncGoals_(book, data.goals, transactions);
  });
}

function nextDue_(value, frequency) {
  const date = new Date(value + 'T00:00:00Z');
  const day = date.getUTCDate();
  if (frequency === 'Weekly') date.setUTCDate(day + 7);
  else {
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + (frequency === 'Monthly' ? 1 : 12));
    const last = new Date(date);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, last.getUTCDate()));
  }
  return date.toISOString().slice(0, 10);
}

function runRecurring() {
  return locked_(() => {
    const book = book_();
    const data = state_(book);
    const posted = new Set(data.transactions.map(t => t.id));
    const today = today_();
    let count = 0;
    const errors = [];
    for (const rule of data.recurring.filter(item => item.status === 'Active' && item.date <= today)) {
      try {
        let processed = 0;
        // shortcut: post up to 60 occurrences per rule per run to bound execution time, rerun to clear a longer backlog.
        while (rule.date <= today && processed < 60) {
          const id = rule.id + '-' + date_(rule.date);
          const next = nextDue_(rule.date, option_(rule.frequency, FREQUENCIES));
          if (!posted.has(id)) {
            const item = transaction_({
              ...rule, currency: data.settings.currency,
              source: rule.account, destination: rule.account,
            }, null, data);
            write_(book, 'transactions', { ...item, id });
            SpreadsheetApp.flush();
            posted.add(id);
            count++;
          }
          rule.date = next;
          write_(book, 'recurring', rule, rule.row);
          processed++;
        }
      } catch (error) {
        errors.push(rule.id + ' (' + rule.date + '): ' + error.message);
        console.error(errors[errors.length - 1]);
      }
    }
    return { count, errors };
  });
}

function installRecurringTrigger_() {
  return locked_(() => {
    if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'runRecurring')) {
      ScriptApp.newTrigger('runRecurring').timeBased().everyDays(1).atHour(6).inTimezone(TZ).create();
    }
  });
}
