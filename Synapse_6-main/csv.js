function csvRecords(text) {
  const records = [];
  let record = [];
  let value = "";
  let inQuotes = false;
  let closedQuote = false;
  const input = text.replace(/^\uFEFF/, "");

  function finishValue() {
    record.push(value);
    value = "";
    closedQuote = false;
  }

  function finishRecord() {
    finishValue();
    if (record.some(field => field.trim())) records.push(record);
    record = [];
  }

  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (inQuotes) {
      if (char !== '"') {
        value += char;
      } else if (input[index + 1] === '"') {
        value += '"';
        index++;
      } else {
        inQuotes = false;
        closedQuote = true;
      }
      continue;
    }
    if (char === ",") {
      finishValue();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index++;
      finishRecord();
    } else if (char === '"' && !value && !closedQuote) {
      inQuotes = true;
    } else if (closedQuote || char === '"') {
      throw new Error("A CSV field has an extra quote or text after a quote.");
    } else {
      value += char;
    }
  }
  if (inQuotes) throw new Error("A quoted CSV field never ended.");
  finishRecord();
  return records;
}

const columns = {
  id: ["unique key", "unique_key"],
  created: ["created date", "created_date"],
  closed: ["closed date", "closed_date"],
  agency: ["agency"],
  problem: ["problem", "complaint type", "complaint_type"],
  borough: ["borough"],
  status: ["status"],
};

export function readRequests(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("The CSV file is empty. Choose a CSV with a header and request rows.");
  }
  const [header, ...records] = csvRecords(text);
  if (!header) throw new Error("The CSV file has no header row.");
  const names = header.map(name => name.trim().toLowerCase());
  const index = Object.fromEntries(Object.entries(columns).map(([field, aliases]) => {
    const position = names.findIndex(name => aliases.includes(name));
    if (position === -1) {
      const displayName = aliases[0].replace(/\b\w/g, letter => letter.toUpperCase());
      throw new Error("Missing required CSV column: " + displayName + ".");
    }
    return [field, position];
  }));
  if (!records.length) throw new Error("The CSV has a header but no request rows.");
  return records.map((fields, row) => {
    if (fields.length !== header.length) {
      throw new Error("CSV row " + (row + 2) + " has " + fields.length + " fields; expected " + header.length + ". Check for a missing value or an unescaped quote.");
    }
    const request = Object.fromEntries(Object.entries(index).map(([field, position]) => [
      field, fields[position].trim(),
    ]));
    for (const field of ["id", "created", "agency", "problem", "borough", "status"]) {
      if (!request[field]) {
        const sourceColumn = Object.entries(index).find(([name]) => name === field)[1];
        throw new Error("CSV row " + (row + 2) + " is missing a value in " + header[sourceColumn].trim() + ".");
      }
    }
    return request;
  });
}
