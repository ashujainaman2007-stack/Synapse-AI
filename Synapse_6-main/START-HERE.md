# Start here

Read [the problem statement](PS.md). Configure `.env` in the repository root (copied from `.env.example`, never inside this static folder) and start the server with Node.js 22+:

```sh
npm start
```

Open [City 311 Dashboard](http://127.0.0.1:3000/) (or the `PORT` configured in your root `.env`).

1. Filter to one borough and one problem. Check what changes in the charts and the request log.
2. Pick an open request and a closed request. Look at the creation and closure information before drawing a conclusion from the summary.
3. Try **Clear filters**, then **Upload CSV** with another extract that has the same columns to store records in Supabase.

See [README.md](README.md), [IDEAS.md](IDEAS.md), and [DATA_SOURCE.md](DATA_SOURCE.md). The bundled sample file (`data/requests.csv`) contains the first 2,000 requests from each of four selected days.
