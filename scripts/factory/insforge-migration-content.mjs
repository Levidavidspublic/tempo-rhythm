function skipInterstatementText(sql) {
  return sql.replace(/^(?:\s+|--[^\r\n]*(?:\r?\n|$)|\/\*[^]*?\*\/)*/u, "");
}

export function matchesAppliedSql(sql, statements) {
  for (const [index, statement] of statements.entries()) {
    const expected = skipInterstatementText(statement).trimEnd().replace(/;$/u, "");
    sql = skipInterstatementText(sql);
    if (!expected || !sql.startsWith(expected)) return false;
    sql = skipInterstatementText(sql.slice(expected.length));
    if (sql.startsWith(";")) {
      sql = sql.slice(1);
    } else if (index < statements.length - 1) {
      return false;
    }
  }
  return skipInterstatementText(sql) === "";
}
