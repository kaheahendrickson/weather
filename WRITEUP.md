# Writeup

## Tradeoffs

**Visitors' cities live in the browser, not the API.** There is no login, so a shared list would let
anyone change everyone's cities. The cost is that the API has no add or remove endpoint for cities, and
a visitor's list doesn't follow them to another device.

**Weather can be up to 15 minutes old.** Everyone shares one cache, so refreshing may show the same data
again. In return, many visitors fit inside Open-Meteo's free daily limit. I estimate about 930 visitors
a day at two or three cities each, calculated from the limits rather than measured.

I also spent less time on code organization and API boundaries on purpose. This is a small new project,
and I thought it was worth more to explore whether it could be a viable product before hardening the
code. Good code is now cheap with AI, so I put more weight on checks that AI can run.

## Happy with

I'm happy that this reached a live, safe and observable MVP within the three hours. In today's software
environment it's crucial to move fast and securely. Ideas need to be launched quickly and tested for
product-market fit, because failing fast and iterating rapidly lead to a higher chance of reaching your
customers' needs.

I'm also happy with the fake Open-Meteo service, which can add delays and outages on demand. Stress tests
against it found a real problem: one visitor asking for many new cities left 48% of other visits missing a city. After the
fix, the same test showed 0%. The backend handled about 250 page visits a second in a test container. I
haven't load tested the live server.

## Unhappy with

The page has no automated tests; only its types and build are checked. The backend and frontend also
each keep their own copy of the API types. A check fails when the two differ, but one copy would be better.

## With more time

- Add automated tests for the page.
- Generate the frontend's types from the backend's API description.
- Add sign-in, so cities are saved through the API and follow people between devices.
- Deploy automatically when a pull request merges.
