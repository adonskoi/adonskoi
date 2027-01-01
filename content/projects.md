+++
title = "Projects"
[extra]
hide_word_count = true
hide_reading_time = true
+++

[Lunar Lander](/lunar-lander/) - a browser version of the 1979 Atari arcade game, drawn with vector lines on a canvas.

[Veer](https://veer.adonskoi.com) - an offline-first weather app for hiking and outdoor decisions.

[rorrim](https://http.adonskoi.com) - an HTTP and WebSocket mirror. It returns every request as JSON, so you can see exactly what your client sends. Over HTTPS, it does not record headers, query strings or bodies.

```
curl 'https://http.adonskoi.com/hello?a=1'
curl https://http.adonskoi.com/webhook --json '{"x": 1}'
```

Query parameters that start with `_` change the response:

- `_status=503` - return this status code
- `_delay=2s` - wait before the response, up to 60 seconds
- `_header=X-Foo:bar` - add a response header
- `_fail_rate=0.3` - fail 30% of requests with a 503
- `_redirect=3` - redirect 3 times, then return the request
- `_stream=5,1s` - send 5 parts, one per second

The limit is 10 requests per second for one IP address. The mirror shows the first 1 MB of a body.
