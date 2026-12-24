/** The reason the server gave for a failed request, or a plain sentence when it gave none. */
export const errorMessage = (error, fallback = 'Something went wrong. Please try again.') =>
    error?.response?.data?.message
    || (error?.response ? fallback : error?.request ? 'Could not reach the server. Please check your internet connection.' : fallback);
