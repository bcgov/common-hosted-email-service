const nunjucks = require('nunjucks');

const { TemplateRenderer } = require('../../../src/components/templateRenderer');

const renderer = new TemplateRenderer();

/** Renders one template with one context */
const renderOne = async (template, context = {}, instance = renderer) => {
  const [[result]] = await instance.renderAll([template], [context]);
  return result;
};

describe('renderAll compatibility', () => {
  const context = {
    body: 'the quick brown fox jumps',
    count: 2,
    html: '<b>bold</b>',
    items: [{ name: 'apple' }, { name: 'banana' }],
    name: 'Ada',
    people: [{ team: 'red' }, { team: 'blue' }, { team: 'red' }],
    price: 3.14159,
    prices: { b: 2, a: 1 },
    tags: ['x', 'y'],
    title: 'hello world',
    user: { address: { city: 'Victoria' } }
  };

  // Rendered in-process with a trusted nunjucks environment for comparison
  const reference = new nunjucks.Environment([]);

  it.each([
    'Hello {{ name }}!',
    '{{ html }} {{ html | safe }}',
    '{% for item in items %}{{ loop.index }}. {{ item.name | upper }}{% if not loop.last %}, {% endif %}{% endfor %}',
    '{% if count > 1 %}many{% elif count == 1 %}one{% else %}none{% endif %}',
    '{{ missing | default("n/a") }} {{ items | length }} {{ tags | join(", ") }} {{ price | round(1) }}',
    '{{ "a-b" | replace("-", "+") }} {{ title | title }} {{ body | truncate(10) }} {{ title | capitalize }}',
    '{% macro greet(who) %}Hi {{ who }}{% endmacro %}{% set x = 3 %}{{ greet(name) }} {{ x * 2 }}',
    '{%- for i in range(3) -%} {{ i }} {%- endfor %}',
    '{{ user.address.city }}|{{ nothing.here }}|{{ user["address"]["city"] }}',
    '{{ name.toUpperCase() }} {{ price.toFixed(2) }}',
    '{% for k, v in prices | dictsort %}{{ k }}={{ v }};{% endfor %}',
    '{% set c = cycler("odd", "even") %}{% for i in items %}{{ c.next() }} {% endfor %}',
    '{% for g in people | groupby("team") %}{{ g.grouper }}:{{ g.list | length }} {% endfor %}',
    'Bonjour {{ name }} — ✓'
  ])('should render %p exactly as in-process nunjucks', async template => {
    const result = await renderOne(template, context);
    expect(result).toEqual(reference.renderString(template, context));
  });

  it('should render every template against every context', async () => {
    const result = await renderer.renderAll(['a {{ x }}', 'b {{ x }}'], [{ x: 1 }, { x: 2 }]);
    expect(result).toEqual([['a 1', 'b 1'], ['a 2', 'b 2']]);
  });

  it('should report template syntax errors as in-process nunjucks does', async () => {
    const template = '{% if %}';
    expect(() => reference.renderString(template, {})).toThrow(/unexpected token/);
    let expected;
    try {
      reference.renderString(template, {});
    } catch (err) {
      expected = err.message;
    }

    await expect(renderOne(template)).rejects.toThrow(expected);
  });
});

describe('renderAll isolation', () => {
  it('should run template code without access to Node.js', async () => {
    const template = '{{ range.constructor("return [typeof process, typeof require, typeof nunjucks].join()")() }}';
    const result = await renderOne(template);
    expect(result).toEqual('undefined,undefined,object');
  });

  it.each([
    '{% include "package.json" %}',
    '{% extends "package.json" %}',
    '{% import "package.json" as pkg %}'
  ])('should not load templates from the file system with %p', async template => {
    await expect(renderOne(template)).rejects.toThrow(/template not found/);
  });

  it('should not share state between calls', async () => {
    await renderOne('{{ range.constructor("globalThis.leaked = \'secret\'; return \'\'")() }}');
    const result = await renderOne('{{ range.constructor("return String(globalThis.leaked)")() }}');
    expect(result).toEqual('undefined');
  });

  it('should reject output that is not rendered strings', async () => {
    // Template code can replace isolate built-ins that the render function relies on
    const template = '{{ range.constructor("Array.prototype.map = function () { return 42; }; return \'\'")() }}';
    await expect(renderer.renderAll([template], [{}, {}])).rejects.toThrow('Template rendering produced invalid output');
  });
});

describe('renderAll limits', () => {
  it('should stop a template that runs too long and keep working', async () => {
    const limited = new TemplateRenderer({ timeout: 100 });
    const template = '{% for a in range(10000) %}{% for b in range(10000) %}{% endfor %}{% endfor %}';

    await expect(renderOne(template, {}, limited)).rejects.toThrow('Template rendering exceeded the time limit');
    expect(await renderOne('still {{ state }}', { state: 'working' }, limited)).toEqual('still working');
  });

  it('should stop a template that uses too much memory and keep working', async () => {
    const limited = new TemplateRenderer({ memoryLimit: 32 });
    const template = '{{ range(50000000) | length }}';

    await expect(renderOne(template, {}, limited)).rejects.toThrow('Template rendering exceeded the memory limit');
    expect(await renderOne('still {{ state }}', { state: 'working' }, limited)).toEqual('still working');
  });
});
