/** True for the few seconds after Dauob files an imported record, so it can flash once. */
export const justFiledByDauob = (record: { isImported?: boolean; createdAt: string }) =>
  Boolean(record.isImported) && Date.now() - Date.parse(record.createdAt) < 3000;
