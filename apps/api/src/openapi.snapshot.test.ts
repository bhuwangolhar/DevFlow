/**
 * The published API description, kept in the repository. A change to any route or contract
 * shows up as a diff to review. Accept one with: npx vitest run openapi.snapshot -u
 */
import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from './openapi';

describe('OpenAPI document', () => {
  it('matches the committed snapshot', async () => {
    const document = `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`;
    await expect(document).toMatchFileSnapshot('../openapi.snapshot.json');
  });
});
