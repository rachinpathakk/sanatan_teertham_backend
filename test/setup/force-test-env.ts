// Runs before every test file. Jest only defaults NODE_ENV to "test" when it is
// unset; force it so a shell with NODE_ENV=development can never make tests
// load `.env` and touch the development database.
process.env.NODE_ENV = 'test';
