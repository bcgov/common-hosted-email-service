const { readFileSync } = require('fs');
const ivm = require('isolated-vm');

/**
 * The full nunjucks browser build, which includes the template compiler.
 * It is loaded into a separate V8 isolate so caller-supplied templates never run in this
 * process: code in a template can reach nothing but the isolate's own plain JavaScript
 * globals (no `require`, `process`, environment variables, file system or network).
 */
const NUNJUCKS_SOURCE = readFileSync(require.resolve('nunjucks/browser/nunjucks.min.js'), 'utf8');

/**
 * Runs inside the isolate. Compiles each template once, using an environment with no
 * template loaders so `include`, `import` and `extends` cannot read anything, and returns a
 * function that renders every template against one context.
 * Environment options are left at the nunjucks defaults (autoescape on), matching the
 * previous in-process `nunjucks.renderString` behaviour.
 */
const COMPILE_TEMPLATES = `
  const env = new nunjucks.Environment([]);
  const templates = $0.map(source => new nunjucks.Template(source, env));
  return context => templates.map(template => template.render(context));
`;

/** Default renderer limits */
const DEFAULTS = Object.freeze({
  /** Isolate heap limit in megabytes */
  memoryLimit: 128,
  /** Maximum milliseconds for any single step run inside the isolate */
  timeout: 1000
});

/**
 * @function releaseQuietly
 * Releases an isolated-vm handle, ignoring failures from an already disposed isolate
 * @param {object} handle An isolated-vm Context or Reference
 */
const releaseQuietly = handle => {
  try {
    if (handle) handle.release();
  } catch {
    // The isolate was disposed, which already released the handle
  }
};

/**
 * @function checkOutput
 * Checks that the isolate returned one rendered string per template.
 * Template code can tamper with the isolate's globals, so its output is not trusted blindly.
 * @param {*} rendered Value copied out of the isolate
 * @param {number} count Expected number of rendered strings
 * @returns {string[]} The rendered strings
 * @throws When the output is not an array of `count` strings
 */
const checkOutput = (rendered, count) => {
  if (!Array.isArray(rendered) || rendered.length !== count || !rendered.every(s => typeof s === 'string')) {
    throw new Error('Template rendering produced invalid output');
  }
  return rendered;
};

/**
 * @function toRenderError
 * Replaces isolated-vm limit errors with clearer messages
 * @param {Error} err The error raised while rendering
 * @param {object} isolate The isolate that was rendering
 * @returns {Error} The error to throw
 */
const toRenderError = (err, isolate) => {
  if (isolate.isDisposed) return new Error('Template rendering exceeded the memory limit');
  if (/timed out/i.test(err?.message)) return new Error('Template rendering exceeded the time limit');
  return err;
};

class TemplateRenderer {
  /**
   * Creates a renderer that runs nunjucks inside a separate V8 isolate
   * @class
   * @param {object} [options] Renderer limits
   * @param {number} [options.memoryLimit=128] Isolate heap limit in megabytes
   * @param {number} [options.timeout=1000] Maximum milliseconds for any single step in the isolate
   */
  constructor(options = {}) {
    this.memoryLimit = options.memoryLimit ?? DEFAULTS.memoryLimit;
    this.timeout = options.timeout ?? DEFAULTS.timeout;
    this.isolate = undefined;
    this.script = undefined;
  }

  /**
   * @function _getIsolate
   * Returns a live isolate and its compiled nunjucks script, replacing an isolate that was
   * disposed (for example after a template exceeded the memory limit)
   * @returns {object} `{ isolate, script }`
   */
  _getIsolate() {
    if (!this.isolate || this.isolate.isDisposed) {
      this.isolate = new ivm.Isolate({ memoryLimit: this.memoryLimit });
      this.script = this.isolate.compileScriptSync(NUNJUCKS_SOURCE);
    }
    return { isolate: this.isolate, script: this.script };
  }

  /**
   * @function renderAll
   * Renders every template against every context.
   * Each call runs in a new isolate context, so nothing one call does is visible to another.
   * @param {string[]} templates Template strings
   * @param {object[]} contexts Key/value objects for template population
   * @returns {Promise<string[][]>} `result[i][j]` is `templates[j]` rendered with `contexts[i]`
   * @throws When a template fails to compile or render, or exceeds a limit
   */
  async renderAll(templates, contexts) {
    const { isolate, script } = this._getIsolate();
    let context;
    let render;
    try {
      context = await isolate.createContext();
      await script.run(context, { timeout: this.timeout });
      render = await context.evalClosure(COMPILE_TEMPLATES, [templates], {
        arguments: { copy: true },
        result: { reference: true },
        timeout: this.timeout
      });

      const results = [];
      for (const ctx of contexts) {
        const rendered = await render.apply(undefined, [ctx], {
          arguments: { copy: true },
          result: { copy: true },
          timeout: this.timeout
        });
        results.push(checkOutput(rendered, templates.length));
      }
      return results;
    } catch (err) {
      throw toRenderError(err, isolate);
    } finally {
      releaseQuietly(render);
      releaseQuietly(context);
    }
  }
}

module.exports = { TemplateRenderer, DEFAULTS };
