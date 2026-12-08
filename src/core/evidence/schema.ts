// A small JSON Schema subset validator (draft-07 keywords used by
// evidence/schemas/*.json): type, required, properties,
// additionalProperties: false, items, enum, pattern, minimum, minItems,
// minLength, uniqueItems, $ref to #/definitions. No dependencies.

export interface Schema {
  $schema?: string;
  $id?: string;
  title?: string;
  description?: string;
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean;
  items?: Schema;
  enum?: readonly unknown[];
  pattern?: string;
  minimum?: number;
  minItems?: number;
  minLength?: number;
  uniqueItems?: boolean;
  $ref?: string;
  definitions?: Record<string, Schema>;
}

function typeOk(type: Schema['type'], value: unknown): boolean {
  switch (type) {
    case 'object':
      return (
        typeof value === 'object' && value !== null && !Array.isArray(value)
      );
    case 'array':
      return Array.isArray(value);
    case 'integer':
      return Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    default:
      return typeof value === type;
  }
}

/** Returns one message per problem, each prefixed with a JSON path. */
export function validate(
  schema: Schema,
  value: unknown,
  root: Schema = schema,
  at = '$'
): string[] {
  if (schema.$ref) {
    const name = schema.$ref.replace('#/definitions/', '');
    const target = root.definitions?.[name];
    if (!target) return [`${at}: unknown $ref ${schema.$ref}`];
    return validate(target, value, root, at);
  }
  const errors: string[] = [];
  if (schema.type && !typeOk(schema.type, value))
    return [`${at}: expected ${schema.type}`];
  if (schema.enum && !schema.enum.includes(value))
    errors.push(`${at}: must be one of ${schema.enum.join(', ')}`);
  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value))
      errors.push(`${at}: does not match ${schema.pattern}`);
    if (schema.minLength !== undefined && value.length < schema.minLength)
      errors.push(`${at}: expected at least ${schema.minLength} character(s)`);
  }
  if (
    typeof value === 'number' &&
    schema.minimum !== undefined &&
    value < schema.minimum
  )
    errors.push(`${at}: must be >= ${schema.minimum}`);
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      errors.push(`${at}: expected at least ${schema.minItems} item(s)`);
    if (
      schema.uniqueItems &&
      new Set(value.map((v) => JSON.stringify(v))).size !== value.length
    )
      errors.push(`${at}: items must be unique`);
    if (schema.items)
      value.forEach((v, i) =>
        errors.push(...validate(schema.items as Schema, v, root, `${at}[${i}]`))
      );
  }
  if (typeOk('object', value) && (schema.properties || schema.required)) {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? [])
      if (!(key in obj)) errors.push(`${at}.${key}: required`);
    for (const [key, v] of Object.entries(obj)) {
      const sub = schema.properties?.[key];
      if (sub) errors.push(...validate(sub, v, root, `${at}.${key}`));
      else if (schema.additionalProperties === false)
        errors.push(`${at}.${key}: unexpected property`);
    }
  }
  return errors;
}
