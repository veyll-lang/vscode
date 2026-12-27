import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import Ajv from 'ajv';

describe('JSON Schemas', () => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  const tomlSchema = JSON.parse(
    fs.readFileSync(path.resolve('schemas/veyl.toml.schema.json'), 'utf8')
  );
  const validateToml = ajv.compile(tomlSchema);

  it('validates a valid veyl.toml manifest', () => {
    const valid = {
      package: {
        name: 'sample_pkg',
        version: '0.1.0',
        edition: '2026',
        class: 'weave',
        license: 'MIT OR Apache-2.0',
      },
      dependencies: {
        core_knot: '^1.0.0',
      },
      constraints: {
        NonNeg: 'forall t: State(t) >= 0',
      },
    };

    assert.equal(validateToml(valid), true, JSON.stringify(validateToml.errors));
  });

  it('rejects invalid Loom package class in veyl.toml', () => {
    const invalid = {
      package: {
        name: 'bad_pkg',
        version: '0.1.0',
        edition: '2026',
        class: 'invalid_class',
      },
    };

    assert.equal(validateToml(invalid), false);
  });

  it('validates a valid veyl.lock lockfile', () => {
    const schema = JSON.parse(
      fs.readFileSync(path.resolve('schemas/veyl.lock.schema.json'), 'utf8')
    );
    const validate = ajv.compile(schema);

    const validLock = {
      version: 1,
      root_package: 'probe_pkg@0.1.0',
      root_checksum: '0x3c4ae2fe645eaff1943a36cab296254dd837eb2c9bfd364bf77121c7a9548acb',
      packages: {},
    };

    assert.equal(validate(validLock), true, JSON.stringify(validate.errors));
  });
});
