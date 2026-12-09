FROM freeradius/freeradius-server:latest

RUN apt-get update && apt-get install -y --no-install-recommends \
    freeradius-postgresql \
    postgresql-client \
    && rm -rf /var/lib/apt/lists/*

COPY docker-entrypoint.sh /usr/local/bin/br-radius-entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/br-radius-entrypoint.sh && chmod +x /usr/local/bin/br-radius-entrypoint.sh

EXPOSE 1812/udp 1813/udp

ENTRYPOINT ["/usr/local/bin/br-radius-entrypoint.sh"]
