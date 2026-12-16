FROM public.ecr.aws/docker/library/php:8.3-apache

RUN apt-get update && apt-get install -y --no-install-recommends \
      libfreetype6-dev libjpeg62-turbo-dev libpng-dev libicu-dev libcurl4-openssl-dev \
      libxml2-dev libzip-dev libonig-dev unzip ca-certificates \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" curl dom gd intl mysqli mbstring opcache xml zip \
    && a2enmod rewrite headers \
    && rm -rf /var/lib/apt/lists/*

COPY . /var/www/html/
COPY docker-entrypoint.sh /usr/local/bin/rekov-itflow-entrypoint
RUN chmod 0755 /usr/local/bin/rekov-itflow-entrypoint \
    && mkdir -p /var/lib/itflow /var/www/html/uploads \
    && chown -R www-data:www-data /var/www/html /var/lib/itflow

ENV APACHE_DOCUMENT_ROOT=/var/www/html
RUN sed -ri 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/000-default.conf \
    && sed -ri 's!/var/www/!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/apache2.conf \
    && printf '\nupload_max_filesize=500M\npost_max_size=500M\nmax_execution_time=300\nmemory_limit=512M\n' > /usr/local/etc/php/conf.d/rekov-ops.ini

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=5 \
  CMD php -r 'if (!is_file("/var/www/html/config.php")) exit(1); require "/var/www/html/config.php"; exit(isset($mysqli) && $mysqli instanceof mysqli && @mysqli_ping($mysqli) ? 0 : 1);'

ENTRYPOINT ["/usr/local/bin/rekov-itflow-entrypoint"]
CMD ["apache2-foreground"]
