const { EventEmitter } = require("events");

const events = new EventEmitter();
events.setMaxListeners(300);

module.exports = events;
