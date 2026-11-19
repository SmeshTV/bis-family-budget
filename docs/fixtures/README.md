# Example statements for the import screen

Drop these into «Import from bank» on the transactions tab, or drag the file
onto the box. Nothing here is a real customer: the people are the ones the demo
database already uses and the amounts are made up.

| File | What it is |
| --- | --- |
| `kaspi.csv` | Kaspi Gold export: prose title, commas, quoted signed amounts, Magnum receipt written twice |
| `kaspi-statement.xlsx` | the same 11 rows in a real workbook, so the .xlsx promise has a file behind it |
| `halyk.csv` | Halyk Bank: semicolons, separate debit and credit columns |
| `halyk-statement.xlsx` | the same 12 rows as a workbook |
| `freedom.csv` | Freedom Finance: English headers, one signed amount column |
| `generic.csv` | anything else: four columns, no bank name |

What the preview should answer, straight from the screen:

```
kaspi-statement.xlsx    format Kaspi       11 rows, 10 new / 1 already seen / 0 without category / 0 unreadable
kaspi.csv               format Kaspi       the same numbers
halyk-statement.xlsx    format Halyk Bank  12 rows, 10 new / 0 already seen / 2 without category / 0 unreadable
halyk.csv               format Halyk Bank  the same numbers
```

The Magnum receipt on 02.11 is in the Kaspi file twice on purpose. Accept the
file once: one movement lands. Accept it again: the second copy is reported as
already seen and the money is not doubled.

A legacy `.xls` from Excel 97-203 is not in this folder because the app refuses
it on purpose and asks for a re-save as `.xlsx`, which is the honest answer
instead of a wrong number.
