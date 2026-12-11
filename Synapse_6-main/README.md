# City 311 Dashboard

Read [PS.md](PS.md) for the challenge and [START-HERE.md](START-HERE.md) for a quick walkthrough.

I put the borough counts on a page for the morning operations meeting.
The desk can narrow it down to a single problem or borough.

From the repository root (`Synapse_6-main/` parent directory), configure `.env` using `.env.example` and start the Express + Supabase server:

```sh
npm start
```

Open http://127.0.0.1:3000/ (or the `PORT` set in `.env`). Use **Upload CSV** to import extracts with the same columns into Supabase (`public.service_requests`).
The bundled file holds the first 2,000 requests from each of four days, so it only covers the early part of each day.

The table is a quick look at recent requests. See [my notes](DEVLOG.md) and [data source](DATA_SOURCE.md).
