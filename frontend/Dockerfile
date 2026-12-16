FROM nginx:latest

ENV API_UPSTREAM=ecommerce-api:3000
ENV NGINX_ENVSUBST_FILTER=^API_UPSTREAM$

COPY default.conf.template /etc/nginx/templates/default.conf.template
COPY index.html styles.css app.js catalog.json /usr/share/nginx/html/
COPY assets/ /usr/share/nginx/html/assets/
