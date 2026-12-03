// @ts-check
const { BasePage } = require('./base-page');

/**
 * Page object for utility tools.
 * Handles base64 encoding/decoding, JWT, URL encoding, timezone conversion, etc.
 */
class UtilityPage extends BasePage {
  constructor(page) {
    super(page);
    // Base64 tools
    this.b64Input = page.getByTestId('b64-input');
    this.b64Output = page.getByTestId('b64-output');
    this.b64EncodeBtn = page.getByTestId('b64-encode-btn');
    this.b64DecodeBtn = page.getByTestId('b64-decode-btn');
    this.b64UrlEncBtn = page.getByTestId('b64-url-enc-btn');
    
    // URL encoding
    this.urlInput = page.getByTestId('url-input');
    this.urlOutput = page.getByTestId('url-output');
    this.urlEncodeBtn = page.getByTestId('url-encode-btn');
    this.urlDecodeBtn = page.getByTestId('url-decode-btn');
    this.urlFullEncBtn = page.getByTestId('url-full-enc-btn');
    
    // JWT tools
    this.jwtInput = page.getByTestId('jwt-input');
    this.jwtDecodeOut = page.getByTestId('jwt-decode-out');
    this.jwtEncodeOut = page.getByTestId('jwt-encode-out');
    this.jwtDecodeBtn = page.getByTestId('jwt-decode-btn');
    this.jwtEncodeBtn = page.getByTestId('jwt-encode-btn');
    this.jwtPayInput = page.getByTestId('jwt-pay-input');
    
    // Time tools
    this.epochInput = page.getByTestId('epoch-input');
    this.epochNowBtn = page.getByTestId('epoch-now-btn');
    this.epochUnit = page.getByTestId('epoch-unit');
    this.humanDateInput = page.getByTestId('human-date-input');
    this.humanNowBtn = page.getByTestId('human-now-btn');
    
    // Timezone conversion
    this.tzFrom = page.getByTestId('tz-from');
    this.tzTo = page.getByTestId('tz-to');
    this.tzSwapBtn = page.getByTestId('tz-swap-btn');
    this.tzConvertBtn = page.getByTestId('tz-convert-btn');
  }

  /**
   * Encode a string to base64.
   * @param {string} input
   * @returns {Promise<string>}
   */
  async encodeBase64(input) {
    await this.b64Input.fill(input);
    await this.b64EncodeBtn.click();
    return this.getText(this.b64Output);
  }

  /**
   * Decode a base64 string.
   * @param {string} input
   * @returns {Promise<string>}
   */
  async decodeBase64(input) {
    await this.b64Input.fill(input);
    await this.b64DecodeBtn.click();
    return this.getText(this.b64Output);
  }

  /**
   * URL encode a string.
   * @param {string} input
   * @returns {Promise<string>}
   */
  async encodeUrl(input) {
    await this.urlInput.fill(input);
    await this.urlEncodeBtn.click();
    return this.getText(this.urlOutput);
  }

  /**
   * URL decode a string.
   * @param {string} input
   * @returns {Promise<string>}
   */
  async decodeUrl(input) {
    await this.urlInput.fill(input);
    await this.urlDecodeBtn.click();
    return this.getText(this.urlOutput);
  }

  /**
   * Decode a JWT token.
   * @param {string} token
   * @returns {Promise<string>}
   */
  async decodeJwt(token) {
    await this.jwtInput.fill(token);
    await this.jwtDecodeBtn.click();
    return this.getText(this.jwtDecodeOut);
  }

  /**
   * Encode a payload as JWT.
   * @param {string} payload
   * @returns {Promise<string>}
   */
  async encodeJwt(payload) {
    await this.jwtPayInput.fill(payload);
    await this.jwtEncodeBtn.click();
    return this.getText(this.jwtEncodeOut);
  }

  /**
   * Convert epoch timestamp to human-readable date.
   * @param {string} epoch
   * @returns {Promise<string>}
   */
  async convertFromEpoch(epoch) {
    await this.epochInput.fill(epoch);
    await this.page.waitForTimeout(500);
    return this.getText(this.humanDateInput);
  }

  /**
   * Convert human-readable date to epoch timestamp.
   * @param {string} date
   * @returns {Promise<string>}
   */
  async convertToEpoch(date) {
    await this.humanDateInput.fill(date);
    await this.page.waitForTimeout(500);
    return this.getText(this.epochInput);
  }

  /**
   * Set epoch to current time.
   */
  async setEpochToNow() {
    await this.epochNowBtn.click();
  }

  /**
   * Set human date to now.
   */
  async setHumanDateToNow() {
    await this.humanNowBtn.click();
  }

  /**
   * Convert time between timezones.
   * @param {string} fromTz - Timezone code
   * @param {string} toTz - Timezone code
   * @returns {Promise<string>}
   */
  async convertTimezone(fromTz, toTz) {
    await this.tzFrom.selectOption(fromTz);
    await this.tzTo.selectOption(toTz);
    await this.tzConvertBtn.click();
    return this.getText(this.page.locator('#tzResult'));
  }

  /**
   * Swap timezone conversion.
   */
  async swapTimezones() {
    await this.tzSwapBtn.click();
  }
}

module.exports = { UtilityPage };
