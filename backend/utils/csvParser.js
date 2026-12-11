const AppError = require("./appError");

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
      throw new AppError(400, "A CSV field has an extra quote or text after a quote.", "INVALID_CSV_SYNTAX");
    } else {
      value += char;
    }
  }

  if (inQuotes) {
    throw new AppError(400, "A quoted CSV field never ended.", "INVALID_CSV_SYNTAX");
  }
  finishRecord();
  return records;
}

const COLUMN_ALIASES = {
  id: ["unique key", "unique_key"],
  created: ["created date", "created_date"],
  closed: ["closed date", "closed_date"],
  agency: ["agency"],
  problem: ["problem", "complaint type", "complaint_type"],
  borough: ["borough"],
  status: ["status"],
};

function parseCsvRequests(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new AppError(400, "The CSV payload is empty. Provide a CSV with a header and request rows.", "EMPTY_CSV");
  }

  const parsed = csvRecords(text);
  const [header, ...records] = parsed;
  if (!header) {
    throw new AppError(400, "The CSV file has no header row.", "MISSING_CSV_HEADER");
  }

  const names = header.map(name => name.trim().toLowerCase());
  const index = Object.fromEntries(
    Object.entries(COLUMN_ALIASES).map(([field, aliases]) => {
      const position = names.findIndex(name => aliases.includes(name));
      if (position === -1) {
        const displayName = aliases[0].replace(/\b\w/g, letter => letter.toUpperCase());
        throw new AppError(400, `Missing required CSV column: ${displayName}.`, "MISSING_CSV_COLUMN");
      }
      return [field, position];
    })
  );

  if (!records.length) {
    throw new AppError(400, "The CSV has a header row but no request rows.", "NO_CSV_ROWS");
  }

  const byKey = new Map();
  let inFileDuplicates = 0;

  for (let rowIdx = 0; rowIdx < records.length; rowIdx++) {
    const fields = records[rowIdx];
    if (fields.length !== header.length) {
      throw new AppError(
        400,
        `CSV row ${rowIdx + 2} has ${fields.length} fields; expected ${header.length}. Check for a missing value or unescaped quote.`,
        "MALFORMED_CSV_ROW"
      );
    }

    const request = Object.fromEntries(
      Object.entries(index).map(([field, position]) => [field, fields[position].trim()])
    );

    for (const requiredField of ["id", "created", "agency", "problem", "borough", "status"]) {
      if (!request[requiredField]) {
        const sourceColIdx = index[requiredField];
        throw new AppError(
          400,
          `CSV row ${rowIdx + 2} is missing a value in ${header[sourceColIdx].trim()}.`,
          "MISSING_REQUIRED_VALUE"
        );
      }
    }

    if (byKey.has(request.id)) {
      inFileDuplicates++;
    }
    byKey.set(request.id, request);
  }

  return {
    totalRows: records.length,
    inFileDuplicates,
    rows: [...byKey.values()],
  };
}

module.exports = {
  parseCsvRequests,
};
