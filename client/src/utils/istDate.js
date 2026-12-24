/** Today's date in India as YYYY-MM-DD. toISOString() would still give yesterday before 5:30 AM. */
export const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
