<?php

test('the home address opens the login page', function () {
    $this->get(route('home'))->assertRedirect(route('login'));
});
