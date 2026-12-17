const config = require('config');
const Problem = require('api-problem');
const log = require('../components/log')(module.filename);
const { validators } = require('../components/validators');

/**
 * Responds when a validator could not finish, for example on malformed input.
 * Express 4 does not catch errors from async middleware: an uncaught one becomes an
 * unhandled rejection, which shuts the application down.
 */
const handleValidationException = (res, err, fn) => {
  log.warn(`Validation could not complete: ${err.message}`, { function: fn });
  return new Problem(422, {
    detail: 'Validation failed',
    errors: [{ value: undefined, message: 'Request body could not be validated.' }]
  }).send(res);
};

const handleValidationErrors = (res, next, errors) => {
  if (errors && errors.length) {
    return new Problem(422, {
      detail: 'Validation failed',
      errors: errors
    }).send(res);
  }

  next();
};

const validation = {
  validateCancelMsg: (req, res, next) => {
    const errors = validators.cancelMsg(req.params);
    handleValidationErrors(res, next, errors);
  },

  validateCancelQuery: (req, res, next) => {
    const errors = validators.cancelQuery(req.query);
    handleValidationErrors(res, next, errors);
  },

  validateEmail: async (req, res, next) => {
    let errors;
    try {
      errors = await validators.email(req.body, config.get('server.attachmentLimit'));
    } catch (err) {
      return handleValidationException(res, err, 'validateEmail');
    }
    handleValidationErrors(res, next, errors);
  },

  validateMerge: async (req, res, next) => {
    let errors;
    try {
      errors = await validators.merge(req.body, config.get('server.attachmentLimit'));
    } catch (err) {
      return handleValidationException(res, err, 'validateMerge');
    }
    handleValidationErrors(res, next, errors);
  },

  validatePromoteMsg: (req, res, next) => {
    const errors = validators.promoteMsg(req.params);
    handleValidationErrors(res, next, errors);
  },

  validatePromoteQuery: (req, res, next) => {
    const errors = validators.promoteQuery(req.query);
    handleValidationErrors(res, next, errors);
  },

  validateStatusFetch: (req, res, next) => {
    const errors = validators.statusFetch(req.params);
    handleValidationErrors(res, next, errors);
  },

  validateStatusQuery: (req, res, next) => {
    const errors = validators.statusQuery(req.query);
    handleValidationErrors(res, next, errors);
  }
};

module.exports = validation;
