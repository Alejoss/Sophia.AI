/** Accept a raw list or a paginated `{ results }` payload. */
export const asMessageList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
};
