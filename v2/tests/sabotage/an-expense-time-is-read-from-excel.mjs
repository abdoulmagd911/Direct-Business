// V833: the times of an expense line read from an Excel file.
export const sabotages = [
  {
    name: 'an-expense-time-stays-a-number-of-days',
    breaks: ['unit:tests/unit/imports/an-expense-time-is-read-from-excel.test.ts'],
    expect: 'are the same from an Excel file and from a CSV',
    edits: [
      {
        file: 'src/modules/imports/normalise.ts',
        find: "approved_at: readableTime(read.get(row, 'Approval/Rejection Date'))",
        replace: "approved_at: read.get(row, 'Approval/Rejection Date')",
      },
    ],
  },
];
