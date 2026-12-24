// Landing 62f in a browser (V570 to V573). Each sabotage takes one promise back; the spec named must go red for it.
export const sabotages = [
  {
    name: 'l62f-e2e-a-correction-forgets-its-version',
    breaks: ['e2e:tests/e2e/landing-62f-typed-kpis.spec.ts'],
    expect: '88%',
    edits: [
      {
        file: 'src/modules/perf/screens/TypeResult.tsx',
        find: 'p_version: held?.version,',
        replace: 'p_version: undefined,',
      },
    ],
  },
  {
    name: 'l62f-e2e-lower-is-better-is-not-said',
    breaks: ['e2e:tests/e2e/landing-62f-typed-kpis-arabic.alone.spec.ts'],
    expect: 'الأقل أفضل',
    edits: [
      {
        file: 'src/modules/perf/screens/KpiPace.tsx',
        find: "better.${row.direction ?? 'higher'}",
        replace: 'better.higher',
      },
    ],
  },
];
