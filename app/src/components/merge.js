const { TemplateRenderer } = require('./templateRenderer');

/** Renders caller-supplied templates in a separate V8 isolate */
const renderer = new TemplateRenderer();

const merge = {
  /** Transforms a template into an array of email messages
   *  @param {object} template A mail merge template
   *  @returns {Promise<object[]>} messages An array of message objects
   */
  mergeTemplate: async template => {
    const {
      body,
      contexts,
      subject,
      ...partialTemplate
    } = template;

    const rendered = await renderer.renderAll([body, subject], contexts.map(entry => entry.context));

    return contexts.map((entry, i) => {
      return Object.assign({
        body: rendered[i][0],
        cc: entry.cc,
        bcc: entry.bcc,
        delayTS: entry.delayTS,
        subject: rendered[i][1],
        tag: entry.tag,
        to: entry.to
      }, partialTemplate);
    });
  },

  /** Applies the context onto the template based on the template dialect
   *  @param {string} template A template string
   *  @param {object} context A key/value object store for template population
   *  @param {string} [dialect=nunjucks] The dialect the `template` string is formatted in
   *  @returns {Promise<string>} A rendered merge output
   *  @throws When unsupported `dialect` is used
   */
  renderMerge: async (template, context, dialect = 'nunjucks') => {
    if (dialect === 'nunjucks') {
      const [[rendered]] = await renderer.renderAll([template], [context]);
      return rendered;
    } else {
      throw new Error(`Dialect ${dialect} not supported`);
    }
  }
};

module.exports = merge;
