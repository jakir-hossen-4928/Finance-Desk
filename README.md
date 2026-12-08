# Finance Desk

A personal finance dashboard for salary, extra income, loan repayments, expenses, savings, budgets, and remittances. Each person installs their own copy in Google Apps Script and stores their records in a private Google Sheet they own.

[Set up your Google Sheet](#set-up-your-google-sheet) · [Record your first transaction](#record-your-first-transaction) · [Try the local preview](#local-preview)

![Finance Desk dashboard with sample balances, a cash flow chart, and a monthly budget alert](docs/dashboard.png)

*The screenshot uses sample data from the local preview.*

## What you can track

- **Income and expenses** with searchable records, editable categories, and shortcuts for salary and daily expenses.
- **Balances and cash flow** across cash, bank, wallet, and savings accounts, with monthly and financial-year views.
- **Budgets and savings goals** with progress, deposits, withdrawals, and recurring entries.
- **Remittances** with transfer history and a payout estimator that uses the sending and receiving countries saved in Settings. The estimator uses the provider rate you enter and shows the amount before fees.
- **14 currencies** including SAR, BDT, PHP, IDR, PKR, INR, NPR, LKR, EGP, SDG, ETB, KES, UGX, and USD. The default base currency is SAR, and the app uses Asia/Riyadh dates.
- **English or Saudi Arabic interface.** Settings → Language switches the whole dashboard to Arabic and flips the layout to right-to-left; money keeps Western digits (0-9) to match the sheet and bank output.

## Screenshots

| | |
| --- | --- |
| ![Income records](docs/income.png) | ![Loan overview and lenders](docs/loan.png) |
| ![Expenses list with search and filters](docs/expenses.png) | ![Remittance history and payout estimator](docs/remittances.png) |
| ![Savings goals with progress](docs/savings.png) | ![Monthly budgets](docs/budgets.png) |
| ![Accounts and balances](docs/accounts.png) | ![Recurring transactions](docs/recurring.png) |
| ![Categories](docs/categories.png) | ![Settings with the Language option](docs/settings.png) |
| ![Quick expense dialog](docs/quick-expense.png) | ![Dark theme dashboard](docs/dark-theme.png) |
| ![Arabic right-to-left dashboard](docs/arabic-rtl.png) | ![Mobile dashboard](docs/mobile.png) |
| ![Mobile navigation menu](docs/mobile-menu.png) | |

*Captured from the local preview with sample data.*

## Set up your Google Sheet

You need a Google account with access to Google Sheets and Apps Script. The Google-hosted setup uses the three source files below. Node.js is only used for local testing.

1. **Create a blank, private Google Sheet.** Open **Extensions → Apps Script** from that sheet. This creates a script attached to the spreadsheet. [Google’s guide to bound scripts](https://developers.google.com/apps-script/guides/bound)
2. **Add the source files.** Replace the contents of the editor’s **Code.gs** with [Code.gs](Code.gs). Click **+ → HTML**, name the new file **Index**, and replace its contents with [Index.html](Index.html).
3. **Add the manifest.** Open **Project Settings** and enable **Show “appsscript.json” manifest file in editor**. Return to **Editor**, replace the manifest contents with [appsscript.json](appsscript.json), and save the project. [Google’s manifest documentation](https://developers.google.com/apps-script/concepts/manifests)
4. **Initialize the spreadsheet.** In the function menu, select **setupDatabase** and click **Run**. Approve access with the Google account that owns the sheet. Return to Sheets and confirm these eight tabs appear: **Transactions**, **Accounts**, **Categories**, **Monthly Budgets**, **Savings Goals**, **Recurring Transactions**, **Loans**, and **Settings**. Setup adds headers, default accounts and categories, and validation. It preserves existing records and stops if a required tab has incompatible headers.
5. **Deploy the web app.** Open **Deploy → New deployment**, choose **Web app**, set **Execute as** to **Me** and **Who has access** to **Only myself**, then click **Deploy**. Copy the web app URL ending in `/exec` and open it while signed in to the same account. Keep the source spreadsheet private. [Google’s web app deployment guide](https://developers.google.com/apps-script/guides/web)

## Record your first transaction

1. Open **Settings** to choose your base currency before entering financial records. You can also set a savings target and your financial year start.
2. Open **Accounts** and enter each balance as it stood before your first recorded transaction. The default accounts are Cash, Bank Account, Digital Wallet, and Savings Account.
3. Use **Log salary** or **Quick expense** on the dashboard. Save an entry and confirm it appears in the **Transactions** tab of your Google Sheet.
4. Open **Budgets** to add a limit for an expense category and month. Use **Savings** to create a goal and record deposits or withdrawals.

Account balances and budgets use the base currency. For an entry in a different currency, enter the number of base-currency units per one unit of the transaction currency. Savings deposits and withdrawals move money between accounts and leave the combined balance unchanged. A savings goal’s initial amount allocates funds already saved and does not create an account movement.

### Remittance countries

When upgrading an existing installation, run **setupDatabase** again after replacing the project files. It adds the country columns to the existing Settings tab, plus the Language column (default English) behind Settings → Language. The default route is Saudi Arabia to Bangladesh. Select **Edit settings** to change the sending and receiving countries. The picker covers the countries whose currencies the ledger supports. The route sets the currencies for new remittance entries and estimates. Existing transfers remain in the ledger under their recorded currencies.

### Monthly salary, extra income, and loan repayments

- Go to **Income → Set monthly salary**. Set your fixed salary, receiving account, and next payday. The rule creates income entries when you post due transactions or when your daily trigger runs. Use **Add income** for overtime, freelance work, or other irregular income. Use **Log salary** for manual entries if you are not using a salary rule for that payday.
- Go to **Loan → Add loan**. Enter who you borrowed from, the amount, the original currency, and the date you borrowed it. Leave the monthly installment blank if you pay different amounts each month.
- After each payment, choose **Log repayment** next to the lender and enter the actual payment date. Select any month to see the amount paid to each lender and expand the payment details. The current balance includes all repayments recorded through today.
- If you previously started tracking with a reduced balance, keep that balance and its original tracking date when editing your existing record. Payments made before that date are already reflected in the recorded amount.

For a BDT loan paid in SAR, enter the amount paid in SAR and the BDT amount actually credited by the lender. The app deducts the SAR payment from your account and the BDT credit from your loan balance. Existing loans keep the ledger currency they were tracked in. When upgrading from the single-loan version, setup brings the existing balance and repayment history into a loan labeled **Existing loan**. Edit that loan to add the lender name. The monthly figure covers that month's installment and does not roll missed installments into the next month. Interest and fees are not accrued automatically.

### Recurring entries

Use **Recurring → Post due transactions** to process due entries manually. To automate it, open **Triggers** in Apps Script and add a **Time-driven** trigger for **runRecurring** on a daily schedule. Monthly and yearly rules use the last valid day if the next month has fewer days, then continue from that adjusted day. [Google’s time-driven trigger guide](https://developers.google.com/apps-script/guides/triggers/installable#time-driven_triggers)

## Update an existing installation

Replace the source files in the same bound script project, save them, and rerun **setupDatabase** to refresh the spreadsheet validations. Then open **Deploy → Manage deployments**, edit your web app deployment, select **New version**, and deploy. Keep using the existing web app URL. [Google’s guide to managing deployments](https://developers.google.com/apps-script/concepts/deployments)

| If you see this | Check this |
| --- | --- |
| Setup reports incompatible headers | Start with a blank sheet, or check that the app’s existing tab headers match the source. Preserve your original data before altering headers. |
| The deployment URL asks for access | Verify that you’re signed in with the Google account that deployed it and that the deployment is set to **Only myself**. |
| The deployed app still shows an older version | Edit the deployment and select **New version**. Saving source files alone updates the draft. |
| The local preview refuses to connect | Run the local preview command below and leave it running while you use the browser. |

## Local preview

With Node.js installed, run these commands in the project folder:

```sh
node finance.test.cjs
node finance.test.cjs --serve
```

Open [http://127.0.0.1:8743/](http://127.0.0.1:8743/) for the sample dashboard. The preview uses an in-memory Google Sheets mock and resets when the server stops. The deployed app uses your own sheet. Chart.js and Lucide are loaded from jsDelivr.
