import { z } from 'zod';

// Every word of a tool's schema is sent to the model on each turn. It is told only what it needs to fill the
// fields in; limits and defaults are still enforced here, by the full schema, when the call arrives.
const DROP = new Set(['$schema', 'default', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'pattern', 'format', 'additionalProperties', 'propertyNames']);

function prune(node) {
  if (Array.isArray(node)) return node.map(prune);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'properties') out[key] = Object.fromEntries(Object.entries(value).map(([name, child]) => [name, prune(child)]));
    else if (!DROP.has(key)) out[key] = prune(value);
  }
  return out;
}

export const advertised = (schema) => prune(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }));

// One line per problem, so a wrong call costs as little as possible to put right.
export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const problems = result.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || 'input'}: ${i.message}`);
  throw new Error(problems.join('; '));
}
